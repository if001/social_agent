import { and, asc, desc, eq, gt, inArray, isNotNull, lte, lt, ne, sql } from "drizzle-orm";
import { errorLogContext, noopLogger, type Logger } from "../../observability/logger.js";

import type { PendingOutput, RuntimeExecutionInput, RuntimePersistence } from "../../application/agent-runtime.js";
import type { IdGenerator, MemoryEmbeddingPreparer } from "../../application/ports.js";
import type { EmotionEventResult } from "../../application/emotion-runtime.js";
import { DomainError, type AgentCoreInput, type AgentRunResult, type DomainEvent, type MessageEnvelope, type ToolExecutionRecord } from "../../domain/contracts.js";
import { PostgresEventTransaction } from "./event-transaction.js";
import { PostgresUnitOfWork } from "./postgres.js";
import type { RuntimeDatabase } from "./runtime-database.js";
import { conversationMessages, conversations, events, messageProcessing, messages, messageReceipts, outboxMessages, runtimeCorrelations, runtimeRateWindows } from "./schema.js";
import type { ObservationGateAudit } from "../../application/observation-gate.js";
import { observationFromEvent } from "./postgres-agent-context-loader.js";
import { conversationKey, conversationThreadKey } from "./conversation-key.js";
import { userMainSubjectId } from "../../application/canonical-subject.js";
import { PostgresConcernEmbeddingLifecycle } from "./postgres-concern-embedding.js";
import { ConcernLifecycleService } from "../../application/concern-lifecycle.js";
import type { ConversationRouteAudit, ResumableConversation } from "../../application/idle-conversation-gate.js";

type RuntimeInputLoader = (event: DomainEvent) => Promise<AgentCoreInput | RuntimeExecutionInput>;
const concernLifecycle = new ConcernLifecycleService();
/** The canonical pre-execution Agent Core input used by audit and Integration. */
function decisionInputSnapshot(input: AgentCoreInput): AgentCoreInput { return input; }
/** Audit retains transport provenance; Agent Core only ever receives `input.observation`. */
function auditObservation(input: AgentCoreInput, event: DomainEvent): unknown {
  const actorId = typeof event.payload.actorId === "string" ? event.payload.actorId : typeof event.payload.senderAgentId === "string" ? event.payload.senderAgentId : undefined;
  const actorType = event.payload.actorType === "human" || event.payload.actorType === "agent" || event.payload.actorType === "tool" || event.payload.actorType === "system" ? event.payload.actorType : "unknown";
  const sourceId = typeof event.payload.sourceId === "string" ? event.payload.sourceId : undefined;
  return {
    ...input.observation,
    ...(actorId === undefined ? {} : { actor: { id: actorId, type: actorType } }),
    source: { ...(input.observation.source ?? { type: "unknown", direct: false }), ...(sourceId === undefined ? {} : { id: sourceId }) },
    content: event.payload
  };
}

type PeerConversationSettings = { readonly maxTurns: number; readonly maxActive: number; readonly resumeTtlMs: number; readonly replyCooldownMs: number; readonly burstTurns: number; readonly burstCooldownMs: number };
const defaultPeerConversation: PeerConversationSettings = { maxTurns: 15, maxActive: 3, resumeTtlMs: 86_400_000, replyCooldownMs: 60_000, burstTurns: 5, burstCooldownMs: 1_800_000 };

export class PostgresRuntimePersistence implements RuntimePersistence {
  readonly #transaction: PostgresEventTransaction;
  constructor(private readonly database: RuntimeDatabase, private readonly inputLoader: RuntimeInputLoader, private readonly ids: IdGenerator, private readonly now: () => Date, private readonly agentId?: string, private readonly correlationTtlMs = 7 * 86_400_000, private readonly rateWindowRetentionMs = 3_600_000, private readonly concernEmbeddings?: MemoryEmbeddingPreparer, private readonly peerConversation: PeerConversationSettings = defaultPeerConversation, private readonly logger: Logger = noopLogger) { this.#transaction = new PostgresEventTransaction(new PostgresUnitOfWork(database.native), ids, now); }

  async hasReceipt(destination: string, messageId: string): Promise<boolean> {
    return (await this.database.db.select({ messageId: messageReceipts.messageId }).from(messageReceipts).where(and(
      eq(messageReceipts.destination, destination),
      eq(messageReceipts.messageId, messageId),
      eq(messageReceipts.status, "completed")
    )).limit(1)).length === 1;
  }
  claimObservationGate(destination: string, messageId: string): Promise<boolean> { return this.#transaction.claimObservationGate(destination, messageId); }
  releaseObservationGate(destination: string, messageId: string): Promise<void> { return this.#transaction.releaseObservationGate(destination, messageId); }
  loadInput(event: DomainEvent): Promise<AgentCoreInput> { return this.inputLoader(event); }
  async activePeerConversationCount(agentId: string): Promise<number> {
    const row = (await this.database.db.select({ count: sql<number>`count(*)::int` }).from(conversations).where(and(eq(conversations.agentId, agentId), eq(conversations.status, "active"), and(isNotNull(conversations.counterpartSubjectId), ne(conversations.counterpartSubjectId, userMainSubjectId)))))[0];
    return Number(row?.count ?? 0);
  }

  async conversationByExternalMessage(agentId: string, externalMessageId: string, senderSubjectId?: string): Promise<{ readonly id: string; readonly status: "active" | "inactive"; readonly ownerAgentId: string; readonly counterpartSubjectId?: string | null; readonly lastMessageId?: string | null; readonly lastMessageSenderId: string | null } | undefined> {
    const allRows = await this.database.db.select({ id: conversations.id, status: conversations.status, ownerAgentId: conversations.agentId, counterpartSubjectId: conversations.counterpartSubjectId, updatedAt: conversations.updatedAt })
      .from(conversationMessages).innerJoin(conversations, eq(conversations.id, conversationMessages.conversationId))
      .where(eq(conversationMessages.messageId, externalMessageId)).orderBy(desc(conversations.updatedAt));
    const ownRows = allRows.filter((row) => row.ownerAgentId === agentId);
    const rows = ownRows.length > 0 ? ownRows : allRows;
    if (rows.length === 0) return undefined;
    const targets = await Promise.all(rows.map(async (row) => {
      const last = (await this.database.db.select({ id: messages.id, senderId: messages.senderId }).from(conversationMessages).innerJoin(messages, eq(messages.id, conversationMessages.messageId))
        .where(eq(conversationMessages.conversationId, row.id)).orderBy(desc(messages.createdAt), desc(messages.id)).limit(1))[0];
      return { ...row, lastMessageId: last?.id ?? null, lastMessageSenderId: last?.senderId ?? null };
    }));
    const participant = senderSubjectId === undefined ? undefined : targets.find((row) => (row.ownerAgentId === senderSubjectId || row.counterpartSubjectId === senderSubjectId) && row.status === "active") ?? targets.find((row) => row.ownerAgentId === senderSubjectId || row.counterpartSubjectId === senderSubjectId);
    const containsParticipant = (row: (typeof targets)[number], subjectId: string): boolean => row.ownerAgentId === subjectId || row.counterpartSubjectId === subjectId;
    const foreignParticipantRows = targets.filter((row) => containsParticipant(row, agentId));
    const rowsWithCurrentAndSender = senderSubjectId === undefined ? [] : foreignParticipantRows.filter((row) => containsParticipant(row, senderSubjectId));
    const chosen = ownRows.length > 0
      ? participant ?? targets.find((row) => row.status === "active" && row.lastMessageId === externalMessageId) ?? targets.find((row) => row.status === "active") ?? targets[0]
      : rowsWithCurrentAndSender.find((row) => row.status === "active" && row.lastMessageId === externalMessageId) ?? rowsWithCurrentAndSender.find((row) => row.status === "active") ?? rowsWithCurrentAndSender[0] ?? foreignParticipantRows.find((row) => row.status === "active" && row.lastMessageId === externalMessageId) ?? foreignParticipantRows.find((row) => row.status === "active") ?? foreignParticipantRows[0] ?? targets.find((row) => row.status === "active" && row.lastMessageId === externalMessageId) ?? targets.find((row) => row.status === "active") ?? targets[0];
    if (chosen === undefined) return undefined;
    return { id: chosen.id, status: chosen.status === "active" ? "active" as const : "inactive" as const, ownerAgentId: chosen.ownerAgentId, counterpartSubjectId: chosen.counterpartSubjectId, lastMessageId: chosen.lastMessageId, lastMessageSenderId: chosen.lastMessageSenderId };
  }

  async conversationContainsExternalMessage(agentId: string, conversationId: string, externalMessageId: string): Promise<boolean> {
    const row = (await this.database.db.select({ id: conversationMessages.messageId }).from(conversationMessages).innerJoin(conversations, eq(conversations.id, conversationMessages.conversationId)).where(and(eq(conversations.agentId, agentId), eq(conversationMessages.conversationId, conversationId), eq(conversationMessages.messageId, externalMessageId))).limit(1))[0];
    return row !== undefined;
  }

  async conversationBranchContainsPair(agentId: string, conversationId: string, counterpartSubjectId: string): Promise<boolean> {
    // A Conversation state is Agent-owned, so only the current Agent's states can duplicate its pair.
    const seen = new Set<string>([conversationId]);
    let frontier = [conversationId];
    while (frontier.length > 0) {
      const group = await this.database.db.select({ ownerId: conversations.agentId, counterpartId: conversations.counterpartSubjectId })
        .from(conversations).where(inArray(conversations.id, frontier));
      if (group.some((row) => row.ownerId === agentId && row.counterpartId === counterpartSubjectId)) return true;
      const messageRows = await this.database.db.select({ messageId: conversationMessages.messageId })
        .from(conversationMessages).where(inArray(conversationMessages.conversationId, frontier));
      const messageIds = [...new Set(messageRows.map((row) => row.messageId))];
      if (messageIds.length === 0) return false;
      const connectedRows = await this.database.db.select({ conversationId: conversationMessages.conversationId })
        .from(conversationMessages).where(inArray(conversationMessages.messageId, messageIds));
      frontier = [...new Set(connectedRows.map((row) => row.conversationId))].filter((id) => !seen.has(id));
      for (const id of frontier) seen.add(id);
    }
    return false;
  }

  async normalMessageByExternalMessage(agentId: string, externalMessageId: string): Promise<{ readonly senderId: string } | undefined> {
    const row = (await this.database.db.select({ senderId: messages.senderId }).from(messages).where(and(eq(messages.id, externalMessageId), eq(messages.senderId, agentId))).limit(1))[0];
    return row;
  }

  async activePeerAgentIds(event: DomainEvent): Promise<readonly string[]> {
    const rows = await this.database.db.select({ counterpart: conversations.counterpartSubjectId }).from(conversations)
      .where(and(eq(conversations.agentId, event.agentId), eq(conversations.status, "active"), and(isNotNull(conversations.counterpartSubjectId), ne(conversations.counterpartSubjectId, userMainSubjectId))));
    return rows.flatMap(({ counterpart }) => counterpart === null ? [] : [counterpart]);
  }

  async resumableConversations(event: DomainEvent): Promise<readonly ResumableConversation[]> {
    const now = this.now();
    const cutoff = new Date(now.getTime() - this.peerConversation.resumeTtlMs);
    const rows = await this.database.db.select({ id: conversations.id, counterpart: conversations.counterpartSubjectId, lastActivityAt: conversations.lastActivityAt, response: conversations.responseTurnCount, burst: conversations.burstTurnCount, reply: conversations.replyCooldownUntil, burstCooldown: conversations.burstCooldownUntil })
      .from(conversations).where(and(eq(conversations.agentId, event.agentId), eq(conversations.status, "active"), and(isNotNull(conversations.counterpartSubjectId), ne(conversations.counterpartSubjectId, userMainSubjectId)), gt(conversations.lastActivityAt, cutoff), lt(conversations.responseTurnCount, this.peerConversation.maxTurns))).orderBy(desc(conversations.lastActivityAt)).limit(12);
    const candidates: ResumableConversation[] = [];
    for (const row of rows) {
      const recent = await this.database.db.select({ senderId: messages.senderId, messageId: messages.id, eventId: messageProcessing.eventId })
        .from(conversationMessages)
        .innerJoin(messages, eq(messages.id, conversationMessages.messageId))
        .leftJoin(messageProcessing, and(eq(messageProcessing.messageId, messages.id), eq(messageProcessing.agentId, event.agentId)))
        .where(eq(conversationMessages.conversationId, row.id))
        .orderBy(desc(messages.createdAt), desc(messages.id)).limit(1);
      const last = recent[0];
      const counterpart = row.counterpart ?? "";
      if (last === undefined || counterpart === "" || last.senderId !== counterpart) continue;
      const cooldown = [row.reply, row.burstCooldown].filter((value): value is Date => value instanceof Date && value.getTime() > now.getTime()).sort((a, b) => a.getTime() - b.getTime())[0];
      if (cooldown !== undefined) continue;
      const inboundHistory = last.eventId === null ? undefined : (await this.database.db.select({ observation: events.observation }).from(events).where(eq(events.id, last.eventId)).limit(1))[0];
      const extractText = (value: unknown): string => JSON.stringify(value ?? null).match(/"(?:text|content|summary)":"((?:[^"\\]|\\.)*)"/u)?.[1]?.replace(/\\n/gu, "\n").slice(0, 400) ?? "";
      candidates.push({ peerName: counterpart, lastMessage: { sender: "counterpart", content: extractText(inboundHistory) }, lastActivityAt: (row.lastActivityAt ?? now).toISOString(), remainingTurns: this.peerConversation.maxTurns - row.response, burstRemaining: Math.max(0, this.peerConversation.burstTurns - row.burst), peerAgentId: counterpart, replyTo: last.messageId, conversationId: row.id });
      if (candidates.length >= 3) break;
    }
    return candidates;
  }
  async conversationCooldown(event: DomainEvent): Promise<Date | undefined> {
    const correlationId = event.correlationId ?? event.id;
    const fields = { status: conversations.status, counterpart: conversations.counterpartSubjectId, reply: conversations.replyCooldownUntil, burst: conversations.burstCooldownUntil };
    let row = (await this.database.db.select(fields).from(conversations).where(eq(conversations.id, conversationKey(event.agentId, correlationId))).limit(1))[0];
    // Observed peer posts and replies to a re-rooted conversation have a new
    // correlation. Resolve the same active peer Conversation by counterpart so
    // reply / burst cooldowns also apply to them.
    const subjectId = typeof event.payload.subjectId === "string" ? event.payload.subjectId : undefined;
    if ((row === undefined || row.status !== "active" || row.counterpart === null || row.counterpart === userMainSubjectId) && subjectId !== undefined) {
      row = (await this.database.db.select(fields).from(conversations).where(and(eq(conversations.agentId, event.agentId), eq(conversations.status, "active"), eq(conversations.counterpartSubjectId, subjectId))).orderBy(desc(conversations.updatedAt)).limit(1))[0];
    }
    if (row === undefined || row.status !== "active" || row.counterpart === null || row.counterpart === userMainSubjectId) return undefined;
    const now = this.now().getTime();
    const candidates = [row.reply, row.burst].filter((value): value is Date => value instanceof Date && value.getTime() > now);
    return candidates.sort((a, b) => a.getTime() - b.getTime())[0];
  }
  async authorizeInbound(event: DomainEvent, messageId: string, maxEventsPerMinute: number): Promise<void> {
    await this.database.transaction(async (tx) => {
      await tx.delete(runtimeCorrelations).where(lt(runtimeCorrelations.createdAt, new Date(Date.now() - this.correlationTtlMs)));
      await tx.delete(runtimeRateWindows).where(lt(runtimeRateWindows.windowStart, new Date(Date.now() - this.rateWindowRetentionMs)));
      const correlation = event.correlationId ?? event.id;
      const claimed = await tx.insert(runtimeCorrelations).values({
        agentId: event.agentId, correlationId: correlation, messageId
      }).onConflictDoUpdate({
        target: [runtimeCorrelations.agentId, runtimeCorrelations.correlationId],
        set: { messageId: event.kind === "message-received" ? messageId : sql`${runtimeCorrelations.messageId}` }
      }).returning({ messageId: runtimeCorrelations.messageId });
      if (claimed[0]?.messageId !== messageId) throw new DomainError("VALIDATION", "Correlation loop detected");
      // PostgreSQL-native: incrementing a rate window must be one atomic upsert.
      const rate = await tx.execute(sql<{ event_count: number }>`INSERT INTO app.runtime_rate_windows(agent_id,window_start,event_count)
        VALUES (${event.agentId},date_trunc('minute',now()),1)
        ON CONFLICT (agent_id,window_start) DO UPDATE SET event_count=app.runtime_rate_windows.event_count+1
        RETURNING event_count`);
      if (Number(rate.rows[0]?.event_count ?? 0) > maxEventsPerMinute) throw new DomainError("VALIDATION", "Agent event rate limit exceeded");
    });
  }
  async cleanupRuntimeState(correlationBefore: Date, rateWindowBefore: Date): Promise<{ readonly correlations: number; readonly rateWindows: number }> {
    return this.database.transaction(async (tx) => {
      const correlations = await tx.delete(runtimeCorrelations).where(lt(runtimeCorrelations.createdAt, correlationBefore)).returning({ id: runtimeCorrelations.correlationId });
      const rateWindows = await tx.delete(runtimeRateWindows).where(lt(runtimeRateWindows.windowStart, rateWindowBefore)).returning({ at: runtimeRateWindows.windowStart });
      return { correlations: correlations.length, rateWindows: rateWindows.length };
    });
  }
  async commit(message: MessageEnvelope, event: DomainEvent, input: AgentCoreInput, result: AgentRunResult, update: EmotionEventResult, outgoing: readonly MessageEnvelope[], eventSubjectIds: readonly string[] = [], observationGate?: ObservationGateAudit, receiptPreclaimed = false, conversationRoute?: ConversationRouteAudit, activeConversationId?: string): Promise<"committed" | "duplicate"> {
    const validatedTools = this.#validTools(input, result.toolExecutions).map((execution) => ({ ...execution, id: this.ids.next() }));
    const currentConcern = input.state.concerns.find(({ status }) => status === "active");
    const focusId = currentConcern?.id;
    const focusedConcerns = focusId === undefined ? [] : [{ ...concernLifecycle.focus(focusId), eventId: event.id }];
    const correlationId = event.correlationId ?? event.id;
    // An active continuation must update the Conversation row it came from.
    // The correlation of an observed peer root is the new message itself, so
    // deriving the id from it would create a second Conversation for the same
    // peer and break the active invariant.
    const existingConversation = input.conversation?.status === "active";
    const conversationId = existingConversation && activeConversationId !== undefined ? activeConversationId : conversationKey(event.agentId, correlationId);
    const isSocial = event.kind === "message-received";
    const response = outgoing.some(({ payload }) => {
      if (payload.type !== "agent-response" || typeof payload.text !== "string" || payload.text.trim() === "" || typeof payload.replyContext !== "object" || payload.replyContext === null) return false;
      const messageId = (payload.replyContext as Record<string, unknown>).messageId;
      return typeof messageId === "string" && messageId.trim() !== "";
    });
    const peerInitiatedCandidate = event.kind !== "message-received" && input.conversation?.status === "candidate";
    const peerDelivery = outgoing.some(({ payload }) => typeof payload.peer === "object" && payload.peer !== null);
    const replyContext = typeof event.payload.replyContext === "object" && event.payload.replyContext !== null ? event.payload.replyContext as Record<string, unknown> : undefined;
    const externalMessageId = typeof replyContext?.messageId === "string" ? replyContext.messageId : undefined;
    const parentExternalMessageId = typeof replyContext?.referencedMessageId === "string" ? replyContext.referencedMessageId : undefined;
    // A recipient change (for example a peer conversation that also mentions
    // the owner) never replaces its existing Conversation. Only a candidate
    // or active Conversation can be persisted.
    const peerConversation = event.payload.senderKind === "peer" || peerDelivery || input.conversation?.counterpart !== undefined;
    const responseTurn = response && peerConversation;
    const rootMessageId = parentExternalMessageId ?? externalMessageId;
    const outgoingPeerAgentId = outgoing.map(({ payload }) => typeof payload.peer === "object" && payload.peer !== null ? (payload.peer as Record<string, unknown>).agentId : undefined).find((value): value is string => typeof value === "string");
    const eventSubjectId = typeof event.payload.subjectId === "string" ? event.payload.subjectId : undefined;
    const counterpartSubjectId = eventSubjectId ?? (outgoingPeerAgentId);
    const threadKey = conversationThreadKey(event);
    const now = this.now();
    let reusedPeerConversation: { readonly id: string } | undefined;
    if (input.conversation !== undefined && !existingConversation && peerConversation && response) {
      const active = await this.database.db.select({ id: conversations.id, counterpart: conversations.counterpartSubjectId, threadKey: conversations.threadKey }).from(conversations).where(and(eq(conversations.agentId, event.agentId), eq(conversations.status, "active"), and(isNotNull(conversations.counterpartSubjectId), ne(conversations.counterpartSubjectId, userMainSubjectId))));
      const samePeer = event.kind === "message-received" || counterpartSubjectId === undefined ? undefined : active.find((row) => row.counterpart === counterpartSubjectId && (row.threadKey === threadKey || row.threadKey === "unknown"));
      // A scheduled task can address a peer that already has an active
      // Conversation. Reuse that Conversation instead of rejecting the
      // execution merely because the Event kind is not message-received.
      if (samePeer !== undefined) reusedPeerConversation = samePeer;
      else if (active.length >= this.peerConversation.maxActive) throw new DomainError("VALIDATION", "Peer conversation active limit exceeded");
    }
    const conversation = input.conversation !== undefined && (existingConversation || ((isSocial || peerInitiatedCandidate) && (!peerInitiatedCandidate || peerDelivery) && response))
      ? { id: reusedPeerConversation?.id ?? conversationId, correlationId, status: "active" as const, threadKey, ...(counterpartSubjectId === undefined ? {} : { counterpartSubjectId }), ...(existingConversation || rootMessageId === undefined ? {} : { rootMessageId }), ...(typeof event.payload.subjectId === "string" ? { senderId: event.payload.subjectId } : event.payload.senderKind === "human" ? { senderId: userMainSubjectId } : {}), responseTurn, burstTurn: peerConversation, burstTurns: this.peerConversation.burstTurns, burstCooldownMs: this.peerConversation.burstCooldownMs, maxTurns: this.peerConversation.maxTurns, ...(responseTurn ? { replyCooldownUntil: new Date(now.getTime() + this.peerConversation.replyCooldownMs) } : {}), ...(externalMessageId === undefined ? {} : { externalMessageId }), ...(parentExternalMessageId === undefined ? {} : { parentExternalMessageId }) }
      : undefined;
    const activeConcernId = input.state.concerns.find(({ status }) => status === "active")?.id;
    const committed = await this.#transaction.commit({
      destination: message.destination, messageId: message.id,
      event: { id: event.id, agentId: event.agentId, kind: event.kind, observation: auditObservation(input, event), source: message.source, occurredAt: new Date(event.occurredAt), ...(event.causationId === undefined ? {} : { causationId: event.causationId }), ...(event.correlationId === undefined ? {} : { correlationId: event.correlationId }) }, eventSubjectIds,
      receiptPreclaimed,
      ...(observationGate === undefined ? {} : { observationGate }),
      run: { id: input.run.runId, inputStateVersion: input.currentSelf.version, inputSnapshot: decisionInputSnapshot(input), ...(activeConcernId === undefined ? {} : { activeConcernId }), startedAt: new Date(input.run.occurredAt), result: { ...result, memoryRetrievalTrace: input.memoryRetrievalTrace } },
      stateValues: {},
      changes: [],
      emotionChanges: update.changed,
      concernActivities: [...(update.concernActivities ?? []), ...focusedConcerns].map((activity, index) => ({ ...activity, id: `runtime:${input.run.runId}:${String(index)}:${activity.kind}:${activity.concernId}` })),
      toolExecutions: validatedTools,
      outbox: outgoing,
      ...(conversation === undefined ? {} : { conversation }),
      ...(conversationRoute === undefined ? {} : { conversationRoute })
    });
    // ConcernRepository invalidates the retrieval index when active focus
    // changes.  Refill every pending active index here, rather than assuming
    // that only create/derive activities need an embedding.
    if (committed === "committed" && this.concernEmbeddings !== undefined) await new PostgresConcernEmbeddingLifecycle(this.database, this.concernEmbeddings).backfill({ agentId: event.agentId, limit: 20 });
    return committed;
  }

  async recordIgnoredObservation(message: MessageEnvelope, event: DomainEvent, gate: ObservationGateAudit, eventSubjectIds: readonly string[] = [], receiptPreclaimed = false): Promise<"committed" | "duplicate"> {
    return this.#transaction.recordIgnoredObservation({
      destination: message.destination,
      messageId: message.id,
      event: { id: event.id, agentId: event.agentId, kind: event.kind, observation: observationFromEvent(event), source: message.source, occurredAt: new Date(event.occurredAt), ...(event.causationId === undefined ? {} : { causationId: event.causationId }), ...(event.correlationId === undefined ? {} : { correlationId: event.correlationId }) },
      eventSubjectIds,
      receiptPreclaimed,
      gate
    });
  }

  async recordFailure(message: MessageEnvelope, event: DomainEvent, input: AgentCoreInput, error: unknown, toolExecutions: readonly ToolExecutionRecord[], observationGate?: ObservationGateAudit): Promise<void> {
    const validatedTools = this.#validTools(input, toolExecutions).map((execution) => ({ ...execution, id: this.ids.next() }));
    await this.#transaction.recordFailure({
      destination: message.destination, messageId: message.id,
      event: { id: event.id, agentId: event.agentId, kind: event.kind, observation: auditObservation(input, event), source: message.source, occurredAt: new Date(event.occurredAt), ...(event.causationId === undefined ? {} : { causationId: event.causationId }), ...(event.correlationId === undefined ? {} : { correlationId: event.correlationId }) },
      run: { id: input.run.runId, inputStateVersion: input.currentSelf.version, inputSnapshot: decisionInputSnapshot(input), startedAt: new Date(input.run.occurredAt), result: null },
      toolExecutions: validatedTools,
      ...(observationGate === undefined ? {} : { observationGate }),
      failureReason: JSON.stringify(errorLogContext(error))
    });
  }

  async pendingOutbox(limit: number): Promise<readonly PendingOutput[]> {
    const owner = this.agentId === undefined ? undefined : eq(outboxMessages.agentId, this.agentId);
    const rows = await this.database.db.select({ envelope: outboxMessages.envelope }).from(outboxMessages).where(and(
      eq(outboxMessages.status, "pending"),
      lte(outboxMessages.availableAt, sql`now()`),
      owner
    )).orderBy(asc(outboxMessages.createdAt), asc(outboxMessages.id)).limit(limit);
    return rows.map(({ envelope }) => ({ envelope: envelope as MessageEnvelope }));
  }
  async markOutboxSent(id: string): Promise<void> {
    await this.database.db.update(outboxMessages).set({ status: "sent", sentAt: new Date() }).where(eq(outboxMessages.id, id));
  }

  #validTools(input: AgentCoreInput, executions: readonly ToolExecutionRecord[]): readonly ToolExecutionRecord[] {
    const allowed = new Set(input.availableTools.map(({ name }) => name));
    const valid: ToolExecutionRecord[] = [];
    const rejected: { readonly callId: string; readonly name: string; readonly runId: string; readonly eventId: string; readonly reason: "run" | "event" | "tool" }[] = [];
    for (const execution of executions) {
      const reason = execution.runId !== input.run.runId ? "run" : execution.eventId !== input.run.eventId ? "event" : !allowed.has(execution.name) ? "tool" : undefined;
      if (reason === undefined) valid.push(execution);
      else rejected.push({ callId: execution.callId, name: execution.name, runId: execution.runId, eventId: execution.eventId, reason });
    }
    if (rejected.length > 0) this.logger.log("warn", "runtime.tool_execution_rejected", { agentId: input.run.agentId, runId: input.run.runId, eventId: input.run.eventId, rejected: JSON.stringify(rejected) });
    return valid;
  }
}
