import { z } from "zod";

import type { AgentHarness, IdGenerator, MessageQueue, PredictionService } from "./ports.js";
import type { MemoryUpdateHandler } from "./memory-update.js";
import type { ExperienceIntegrationSink } from "./experience-integration.js";
import { decidePeerConversationBranch } from "./peer-conversation-branch.js";
import { DomainError, type AgentAction, type AgentCoreInput, type AgentRunResult, type CurrentAgentState, type DomainEvent, type MessageEnvelope, type ToolExecutionRecord } from "../domain/contracts.js";
import { errorLogContext, noopLogger, type Logger } from "../observability/logger.js";
import type { CanonicalSubjectResolver } from "./canonical-subject.js";
import type { ObservationGate, ObservationGateAudit } from "./observation-gate.js";
import type { ObservationGateInput } from "./observation-gate.js";
import type { PeerCandidate, PeerInitiationGate } from "./peer-initiation-gate.js";
import type { DesireSelector } from "./desire-selector.js";
import type { ConversationRouteAudit, IdleConversationGate, ResumableConversation } from "./idle-conversation-gate.js";
import type { ConcernLifecycle } from "./concern-deactivation.js";
import type { ConversationMemoryContext } from "./conversation-memory-context.js";
import { userMainSubjectId } from "./canonical-subject.js";
import { processStateEmotionAppraisals } from "./process-state.js";
import { describeEmotionEpisodeView, toEmotionEpisodeView } from "../domain/emotion.js";
import { applyEmotionEvent, resolveEmotionTargetId, type EmotionEventResult } from "./emotion-runtime.js";
import { applyCurrentPredictionRewardSignals, refreshPredictionAttentionCandidate } from "./continuous-drive-attention.js";

const SocialAddresseeSchema = z.enum(["self", "user", "peer", "channel", "unknown"]);
const ReplyToSchema = z.object({ speakerName: z.string().min(1).max(120), addressedTo: SocialAddresseeSchema }).strict();
const IncomingPayload = z.discriminatedUnion("type", [
  z.object({ type: z.literal("message-received"), text: z.string().min(1), senderKind: z.enum(["human", "peer"]), addressing: z.enum(["direct", "observed"]), actorId: z.string().min(1).optional(), peerName: z.string().min(1).max(120).optional(), addressedTo: SocialAddresseeSchema.optional(), replyTo: ReplyToSchema.optional(), sourceType: z.enum(["terminal", "discord"]).optional(), sourceId: z.string().min(1).optional(), replyContext: z.record(z.string(), z.unknown()).optional() }),
  // Compatibility readers. No current ingress writes these payloads.
  z.object({ type: z.literal("user-message"), text: z.string().min(1), actorId: z.string().min(1).optional(), actorType: z.enum(["human", "agent"]).optional(), sourceType: z.enum(["terminal", "discord"]).optional(), sourceId: z.string().min(1).optional(), replyContext: z.record(z.string(), z.unknown()).optional() }),
  z.object({ type: z.literal("agent-message"), senderAgentId: z.string().min(1), content: z.string().min(1), provenance: z.record(z.string(), z.unknown()) }),
  z.object({ type: z.literal("external-event"), text: z.string().min(1), facts: z.array(z.string().min(1)).default([]), actorId: z.string().min(1).optional(), sourceId: z.string().min(1), content: z.unknown().optional() }),
  z.object({ type: z.literal("time-event"), reason: z.string().min(1), scheduledFor: z.iso.datetime({ offset: true }).optional() }),
  z.object({ type: z.literal("system-event"), reason: z.string().min(1), change: z.record(z.string(), z.unknown()).optional() })
]);

export type PendingOutput = { readonly envelope: MessageEnvelope };
export type RuntimeExecutionInput = AgentCoreInput & {
  readonly persistentState: CurrentAgentState;
  readonly formationMemories?: readonly { readonly content: string }[];
  /** Runtime-only full candidate pool used to refresh Attention after prediction. */
  readonly attentionCandidatePool?: readonly import("../domain/contracts.js").AttentionCandidate[];
  /** Runtime-only known Relationship subject aliases. Never passed to model/Integration. */
  readonly subjectAliases?: readonly { readonly subjectId: string; readonly label: string }[];
  /** Runtime-only active Conversation identity. Never passed to Agent Core. */
  readonly conversationId?: string;
};
export interface RuntimePersistence {
  hasReceipt(destination: string, messageId: string): Promise<boolean>;
  loadInput(event: DomainEvent): Promise<AgentCoreInput | RuntimeExecutionInput>;
  claimObservationGate(destination: string, messageId: string): Promise<boolean>;
  releaseObservationGate(destination: string, messageId: string): Promise<void>;
  commit(message: MessageEnvelope, event: DomainEvent, input: AgentCoreInput, result: AgentRunResult, update: EmotionEventResult, outgoing: readonly MessageEnvelope[], subjectIds?: readonly string[], observationGate?: ObservationGateAudit, receiptPreclaimed?: boolean, conversationRoute?: ConversationRouteAudit, activeConversationId?: string): Promise<"committed" | "duplicate">;
  recordIgnoredObservation(message: MessageEnvelope, event: DomainEvent, gate: ObservationGateAudit, subjectIds?: readonly string[], receiptPreclaimed?: boolean): Promise<"committed" | "duplicate">;
  recordFailure(message: MessageEnvelope, event: DomainEvent, input: AgentCoreInput, error: unknown, toolExecutions: readonly ToolExecutionRecord[], observationGate?: ObservationGateAudit): Promise<void>;
  pendingOutbox(limit: number): Promise<readonly PendingOutput[]>;
  markOutboxSent(id: string): Promise<void>;
  authorizeInbound(event: DomainEvent, messageId: string, maxEventsPerMinute: number): Promise<void>;
  conversationCooldown?(event: DomainEvent): Promise<Date | undefined>;
  resumableConversations?(event: DomainEvent): Promise<readonly ResumableConversation[]>;
  activePeerAgentIds?(event: DomainEvent): Promise<readonly string[]>;
  conversationContainsExternalMessage?(agentId: string, conversationId: string, externalMessageId: string): Promise<boolean>;
  conversationByExternalMessage?(agentId: string, externalMessageId: string, senderSubjectId?: string): Promise<{ readonly id: string; readonly status: "active" | "inactive"; readonly ownerAgentId: string; readonly counterpartSubjectId?: string | null; readonly lastMessageId?: string | null; readonly lastMessageSenderId: string | null } | undefined>;
  conversationBranchContainsPair?(agentId: string, conversationId: string, counterpartSubjectId: string): Promise<boolean>;
  normalMessageByExternalMessage?(agentId: string, externalMessageId: string): Promise<{ readonly senderId: string } | undefined>;
  activePeerConversationCount?(agentId: string): Promise<number>;
}

export type AgentRuntimeOptions = { readonly destination: string; readonly defaultOutputDestination: string; readonly queue: MessageQueue; readonly harness: AgentHarness; readonly persistence: RuntimePersistence; readonly ids: IdGenerator; readonly now: () => Date; readonly ownerDiscordUserId?: string; readonly defaultOutputChannelId?: string; readonly logger?: Logger; readonly maxAttempts?: number; readonly maxEventsPerMinute?: number; readonly prediction?: PredictionService; readonly memoryUpdateHandler?: MemoryUpdateHandler; readonly experienceIntegration?: ExperienceIntegrationSink; readonly concernLifecycle?: ConcernLifecycle; readonly observationGate?: ObservationGate; readonly conversationMemoryContext?: ConversationMemoryContext; readonly peerInitiationGate?: PeerInitiationGate; readonly idleConversationGate?: IdleConversationGate; readonly desireSelector?: DesireSelector; readonly peers?: readonly PeerCandidate[]; readonly subjects?: CanonicalSubjectResolver; readonly peerConversationMaxActive?: number };

const externalSpeech = (action: AgentAction): string | undefined => action.type === "respond" ? action.content : undefined;
const channelContext = (value: unknown): { readonly channelId: string } | undefined => {
  if (typeof value !== "object" || value === null) return undefined;
  const channelId: unknown = (value as Record<string, unknown>).channelId;
  return typeof channelId === "string" ? { channelId } : undefined;
};
export const observationGateInputFromCore = (input: AgentCoreInput, peerName: string, peerPersonModel?: string): ObservationGateInput => ({
  text: input.observation.summary,
  peerName,
  self: { character: (input.currentSelf.character ?? "").slice(0, 240), values: (input.currentSelf.values ?? "").slice(0, 320), communicationStyle: (input.currentSelf.communicationStyle ?? "").slice(0, 240), boundaries: (input.currentSelf.boundaries ?? "").slice(0, 240) },
  emotions: input.emotionEpisodes.filter(({ status }) => status === "active" || status === "residual").slice(0, 5).map((episode) => describeEmotionEpisodeView(toEmotionEpisodeView(episode))),
  ...(peerPersonModel === undefined ? {} : { peerPersonModel: peerPersonModel.slice(0, 400) }),
  concerns: input.state.concerns.slice(0, 3).map(({ focus }) => focus.slice(0, 240)),
  memories: input.memories.slice(0, 3).map(({ content }) => content.slice(0, 320))
});
type OutgoingBuilder = (action: AgentAction, input: AgentCoreInput, peerTarget?: PeerCandidate, correlationId?: string) => readonly MessageEnvelope[];

export class AgentRuntime {
    #tail: Promise<void> = Promise.resolve();
  constructor(private readonly options: AgentRuntimeOptions) {}
  start(signal: AbortSignal): Promise<void> {
    return this.options.queue.subscribe(this.options.destination, (message) => this.#serialize(() => this.#handle(message, signal)), signal);
  }
  async drain(): Promise<void> { await this.#tail; }
  process(event: DomainEvent, signal: AbortSignal): Promise<AgentAction> {
    return this.#serialize(async () => {
      const occurredAt = new Date(event.occurredAt);
      const message: MessageEnvelope = { id: `internal:${event.id}`, destination: event.agentId, source: "scheduler", sentAt: occurredAt.toISOString(), availableAt: occurredAt.toISOString(), expiresAt: new Date(occurredAt.getTime() + 86_400_000).toISOString(), attempt: 0, payload: { type: "internal-event", eventId: event.id } };
      if (await this.options.persistence.hasReceipt(message.destination, message.id)) return { type: "no-external-action", reason: "Internal Event was already committed" };
      const configuredDestination = typeof event.payload.destination === "string" ? event.payload.destination : this.options.defaultOutputDestination;
      const destination = configuredDestination.trim() !== "" ? configuredDestination : undefined;
      if (destination === undefined) throw new DomainError("VALIDATION", "Autonomous Event requires an owner or default destination");
      const outgoing: OutgoingBuilder = (action, input, peerTarget) => {
        const text = externalSpeech(action);
        const selectedPeer = action.type === "respond" && (action.recipient === "peer" || (peerTarget !== undefined && action.recipient === undefined)) ? peerTarget : undefined;
        const inheritedContext = action.type === "respond" && action.recipient === "channel" ? channelContext(event.payload.replyContext) : event.payload.replyContext;
        const replyContext = selectedPeer === undefined ? inheritedContext ?? (this.options.defaultOutputChannelId === undefined ? undefined : { channelId: this.options.defaultOutputChannelId }) : { channelId: selectedPeer.channelId, ...(selectedPeer.replyTo === undefined ? {} : { messageId: selectedPeer.replyTo }) };
        return text !== undefined ? [this.#responseEnvelope(message, event, input, destination, event.correlationId ?? event.id, {
        type: "agent-response", text, agentId: event.agentId, autonomous: true,
        ...(action.type === "respond" && action.recipient === "user" && this.options.ownerDiscordUserId !== undefined ? { user: { discordUserId: this.options.ownerDiscordUserId } } : {}),
        ...(selectedPeer !== undefined ? { peer: { discordUserId: selectedPeer.discordUserId, agentId: selectedPeer.agentId } } : {}),
        ...(replyContext === undefined ? {} : { replyContext }),
        action: { id: input.run.runId, type: action.type }
      })] : [];
      };
      return this.#execute(message, event, signal, outgoing);
    });
  }
  #responseEnvelope(message: MessageEnvelope, event: DomainEvent, input: AgentCoreInput, destination: string, correlationId: string, payload: Record<string, unknown>): MessageEnvelope {
    const now = this.options.now().toISOString();
    return { id: this.options.ids.next(), destination, source: event.agentId, correlationId, causationId: input.run.runId, sentAt: now, availableAt: now, expiresAt: message.expiresAt, attempt: 0, payload };
  }
  #serialize<T>(work: () => Promise<T>): Promise<T> {
    const result = this.#tail.then(work, work);
    this.#tail = result.then(() => undefined, () => undefined);
    return result;
  }
  async #handle(message: MessageEnvelope, signal: AbortSignal): Promise<void> {
    const logger = (this.options.logger ?? noopLogger).child({ agentId: message.destination, messageId: message.id, correlationId: message.correlationId });
    logger.log("info", "message.received", { source: message.source, payloadType: typeof message.payload.type === "string" ? message.payload.type : "unknown", attempt: message.attempt });
    if (await this.options.persistence.hasReceipt(message.destination, message.id)) { logger.log("info", "message.duplicate_skipped"); return; }
    const now = this.options.now();
    if (Date.parse(message.expiresAt) <= now.getTime()) throw new DomainError("VALIDATION", "Message TTL expired");
        if (message.attempt >= (this.options.maxAttempts ?? 32)) throw new DomainError("VALIDATION", "Message attempt limit exceeded");
    const payload = IncomingPayload.parse(message.payload);
    const transport = { expiresAt: message.expiresAt, ...(message.replyTo === undefined ? {} : { replyTo: message.replyTo }) };
    const inheritedCorrelation = message.correlationId ?? (payload.type === "agent-message" && typeof payload.provenance.correlationId === "string" ? payload.provenance.correlationId : message.id);
    const actionCause = message.causationId ?? (payload.type === "agent-message" && typeof payload.provenance.runId === "string" ? payload.provenance.runId : message.id);
    const kind: DomainEvent["kind"] = payload.type === "message-received" || payload.type === "user-message" || payload.type === "agent-message" ? "message-received" : payload.type === "time-event" ? "time" : payload.type === "system-event" ? "system" : "external";
    const eventPayload = payload.type === "message-received" ? { text: payload.text, senderKind: payload.senderKind, addressing: payload.addressing, actorId: payload.actorId ?? message.source, actorType: payload.senderKind === "peer" ? "agent" : "human", ...(payload.peerName === undefined ? {} : { peerName: payload.peerName }), ...(payload.addressedTo === undefined ? {} : { addressedTo: payload.addressedTo }), ...(payload.replyTo === undefined ? {} : { replyTo: payload.replyTo }), sourceType: payload.sourceType ?? (message.source.startsWith("discord") ? "discord" : "terminal"), ...(payload.sourceId === undefined ? {} : { sourceId: payload.sourceId }), ...(payload.replyContext === undefined ? {} : { replyContext: payload.replyContext }), transport }
      : payload.type === "user-message" ? { text: payload.text, senderKind: payload.actorType === "agent" ? "peer" : "human", addressing: "direct", actorId: payload.actorId ?? message.source, actorType: payload.actorType ?? "human", sourceType: payload.sourceType ?? (message.source.startsWith("discord") ? "discord" : "terminal"), ...(payload.sourceId === undefined ? {} : { sourceId: payload.sourceId }), ...(payload.replyContext === undefined ? {} : { replyContext: payload.replyContext }), transport }
      : payload.type === "agent-message" ? { text: payload.content, senderKind: "peer", addressing: "direct", senderAgentId: payload.senderAgentId, actorId: payload.senderAgentId, actorType: "agent", sourceType: "agent", provenance: payload.provenance, transport }
      : payload.type === "external-event" ? { text: payload.text, facts: payload.facts, actorId: payload.actorId ?? payload.sourceId, actorType: "system", sourceType: "system", sourceId: payload.sourceId, ...(payload.content === undefined ? {} : { content: payload.content }), transport }
      : payload.type === "time-event" ? { reason: payload.reason, sourceType: "scheduler", ...(payload.scheduledFor === undefined ? {} : { scheduledFor: payload.scheduledFor }), transport }
      : { reason: payload.reason, sourceType: "system", ...(payload.change === undefined ? {} : { change: payload.change }), transport };
    const subjectId = this.options.subjects?.resolve(typeof eventPayload.actorId === "string" ? { id: eventPayload.actorId, type: eventPayload.actorType === "human" || eventPayload.actorType === "agent" ? eventPayload.actorType : "unknown" } : undefined);
    const event: DomainEvent = { id: this.options.ids.next(), agentId: message.destination, kind, occurredAt: payload.type === "time-event" && payload.scheduledFor !== undefined ? payload.scheduledFor : this.options.now().toISOString(), payload: { ...eventPayload, ...(subjectId === undefined ? {} : { subjectId }) }, causationId: actionCause, correlationId: inheritedCorrelation };
    logger.log("info", "event.created", { eventId: event.id, eventKind: event.kind, correlationId: inheritedCorrelation });
    const cooldownUntil = event.kind === "message-received" && event.payload.senderKind === "peer" ? await this.options.persistence.conversationCooldown?.(event) : undefined;
    if (cooldownUntil !== undefined && cooldownUntil.getTime() > now.getTime()) {
      await this.options.queue.publish({ ...message, availableAt: cooldownUntil.toISOString() });
      logger.log("info", "message.cooldown_deferred", { eventId: event.id, availableAt: cooldownUntil.toISOString() });
      return;
    }
    await this.options.persistence.authorizeInbound(event, message.id, this.options.maxEventsPerMinute ?? 60);
    const observationGate = this.options.observationGate;
    const isObservedPeer = event.payload.senderKind === "peer" && event.payload.addressing === "observed";
    let gate: ObservationGateAudit | undefined;
    if (isObservedPeer) {
      if (observationGate === undefined) {
        const subject = typeof event.payload.subjectId === "string" ? event.payload.subjectId : undefined;
        await this.options.persistence.recordIgnoredObservation(message, event, { decision: "ignore", reason: "Observation Gateが設定されていないため、通常投稿から会話を開始しない", modelCalls: 0, retrievalCount: 0, failureReason: "Observation Gate is not configured" }, subject === undefined ? [] : [subject]);
        logger.log("warn", "observation_gate.not_configured", { eventId: event.id });
        return;
      }
      if (!await this.options.persistence.claimObservationGate(message.destination, message.id)) { logger.log("info", "observation_gate.duplicate_skipped"); return; }
      gate = await observationGate.decide(event, signal);
      logger.log("info", "observation_gate.completed", { eventId: event.id, decision: gate.decision, modelCalls: gate.modelCalls, retrievalCount: gate.retrievalCount, ...(gate.failureReason === undefined ? {} : { failureReason: gate.failureReason }) });
      if (gate.decision === "ignore") {
        const subject = typeof event.payload.subjectId === "string" ? event.payload.subjectId : undefined;
        await this.options.persistence.recordIgnoredObservation(message, event, gate, subject === undefined ? [] : [subject], true);
        return;
      }
    }
    const direct = event.payload.addressing !== "observed";
    const outgoingDestination = direct ? message.replyTo ?? this.options.defaultOutputDestination : this.options.defaultOutputDestination;
    const outgoing: OutgoingBuilder = (action, input, _peerTarget, correlationId = inheritedCorrelation) => {
      const content = externalSpeech(action);
      if (content === undefined) return [];
      const ownerUser = action.type === "respond" && action.recipient === "user";
      const channelOnly = action.type === "respond" && (action.recipient === "channel" || (ownerUser && event.payload.senderKind !== "human"));
      const replyContext = channelOnly ? channelContext(event.payload.replyContext) : event.payload.replyContext;
      return [this.#responseEnvelope(message, event, input, outgoingDestination, correlationId,
        { type: "agent-response", text: content, agentId: event.agentId, correlationId, action: { id: input.run.runId, type: action.type }, ...(ownerUser && event.payload.senderKind !== "human" && this.options.ownerDiscordUserId !== undefined ? { user: { discordUserId: this.options.ownerDiscordUserId } } : {}), ...(replyContext === undefined ? {} : { replyContext }) }
      )];
    };
    try { await this.#execute(message, event, signal, outgoing, gate, isObservedPeer); }
    catch (error) {
      if (isObservedPeer) await this.options.persistence.releaseObservationGate(message.destination, message.id);
      throw error;
    }
  }
  async #execute(message: MessageEnvelope, event: DomainEvent, signal: AbortSignal, outgoingFor: readonly MessageEnvelope[] | OutgoingBuilder, observationGate?: ObservationGateAudit, receiptPreclaimed = false): Promise<AgentAction> {
    const startedAt = Date.now(); const eventLogger = (this.options.logger ?? noopLogger).child({ agentId: event.agentId, messageId: message.id, eventId: event.id, eventKind: event.kind, correlationId: event.correlationId });
    if (event.payload.targetKind === "memory-update") {
      if (this.options.memoryUpdateHandler === undefined) throw new DomainError("VALIDATION", "MemoryUpdateHandler is not configured");
      const results = await this.options.memoryUpdateHandler.handle(event);
      eventLogger.log("info", "memory_update.completed", { intentCount: results.length, elapsedMs: Date.now() - startedAt });
      return { type: "no-external-action", reason: "MemoryUpdate was applied without an Agent Action" };
    }
    eventLogger.log("info", "context.loading");
    const loaded = await this.options.persistence.loadInput(event);
    const loadedConversationId = "conversationId" in loaded ? loaded.conversationId : undefined;
    const formationMemories = "formationMemories" in loaded ? loaded.formationMemories : undefined;
    let attentionCandidatePool = "attentionCandidatePool" in loaded ? loaded.attentionCandidatePool : undefined;
    let subjectAliases = "subjectAliases" in loaded ? loaded.subjectAliases : undefined;
    // Runtime-only state must never cross the Agent Core boundary.  In
    // particular, Experience Integration persists and later strictly parses
    // `input` as AgentCoreInput when retrying a pending integration.
    const coreInput = { ...loaded };
    Reflect.deleteProperty(coreInput, "persistentState");
    Reflect.deleteProperty(coreInput, "conversationId");
    Reflect.deleteProperty(coreInput, "attentionCandidatePool");
    Reflect.deleteProperty(coreInput, "subjectAliases");
    let input: AgentCoreInput = coreInput;
    let persistentState = "persistentState" in loaded ? loaded.persistentState : input.state;
    let activeConversationId = input.conversation?.status === "active" ? loadedConversationId : undefined;
    const senderSubjectId = typeof event.payload.subjectId === "string" ? event.payload.subjectId : event.payload.senderKind === "human" ? userMainSubjectId : undefined;
    if (event.kind === "message-received" && this.options.persistence.conversationByExternalMessage !== undefined) {
      const replyContext = typeof event.payload.replyContext === "object" && event.payload.replyContext !== null ? event.payload.replyContext as Record<string, unknown> : undefined;
      const repliedTo = typeof replyContext?.referencedMessageId === "string" ? replyContext.referencedMessageId : undefined;
      let replied = repliedTo === undefined ? undefined : await this.options.persistence.conversationByExternalMessage(event.agentId, repliedTo, senderSubjectId);
      if (replied !== undefined && replied.ownerAgentId !== event.agentId) {
        const sourceParticipants = [replied.ownerAgentId, replied.counterpartSubjectId].filter((subjectId): subjectId is string => subjectId !== null && subjectId !== undefined);
        if (sourceParticipants.includes(event.agentId)) {
          const senderIsOtherSourceParticipant = senderSubjectId !== undefined && senderSubjectId !== event.agentId && sourceParticipants.includes(senderSubjectId);
          if (replied.status === "active" && senderIsOtherSourceParticipant) {
            const mirrorCounterpart = sourceParticipants.find((subjectId) => subjectId !== event.agentId);
            const duplicatePair = mirrorCounterpart !== undefined && ((await this.options.persistence.conversationBranchContainsPair?.(event.agentId, replied.id, mirrorCounterpart)) ?? false);
            if (duplicatePair) {
              eventLogger.log("info", "peer_conversation.foreign_participant_duplicate_pair", { conversationId: replied.id, repliedTo, mirrorCounterpart });
              const blockedInput = { ...input, conversation: undefined };
              return await this.#completeWithoutConversation(message, event, blockedInput, persistentState, observationGate, receiptPreclaimed, eventLogger, "同じpairのConversationが分岐系統に既にあるため、新しい会話を開始しない");
            }
            eventLogger.log("info", "peer_conversation.foreign_participant_mirror_start", { conversationId: replied.id, repliedTo });
            replied = undefined;
          }
        }
      }
      if (repliedTo !== undefined && replied === undefined) {
        const normalParent = await this.options.persistence.normalMessageByExternalMessage?.(event.agentId, repliedTo);
        if (normalParent === undefined || normalParent.senderId !== event.agentId) {
          eventLogger.log("info", "peer_conversation.reply_parent_outside_conversations", { repliedTo });
          const blockedInput = { ...input, conversation: undefined };
          return await this.#completeWithoutConversation(message, event, blockedInput, persistentState, observationGate, receiptPreclaimed, eventLogger, "返信先messageがactive Conversationに含まれないため、新しい会話を開始しない");
        }
        eventLogger.log("info", "peer_conversation.normal_message_parent", { repliedTo });
      }
      const targetConversationStatus = replied?.status;
      const sourcePairMembers = replied === undefined ? [] : [replied.ownerAgentId, replied.counterpartSubjectId].filter((subjectId): subjectId is string => subjectId !== null && subjectId !== undefined);
      const senderIsSourceParticipant = senderSubjectId !== undefined && sourcePairMembers.includes(senderSubjectId);
      const currentAgentIsSourceParticipant = sourcePairMembers.includes(event.agentId);
      const participantReply = senderIsSourceParticipant && currentAgentIsSourceParticipant;
      const targetIsLastMessage = replied !== undefined && replied.lastMessageId === repliedTo;
      const mayCreateNew = !(targetConversationStatus === "active" && participantReply && targetIsLastMessage) && event.payload.senderKind === "peer";
      const activeCount = mayCreateNew && this.options.persistence.activePeerConversationCount !== undefined ? await this.options.persistence.activePeerConversationCount(event.agentId) : 0;
      const lastMessageSenderId = replied?.lastMessageSenderId ?? undefined;
      const currentAgentCanBranchAsThirdParty = !currentAgentIsSourceParticipant && senderSubjectId !== undefined && senderSubjectId === lastMessageSenderId;
      const thirdPartySubjectId = participantReply ? undefined
        : currentAgentIsSourceParticipant ? senderSubjectId
        : currentAgentCanBranchAsThirdParty ? event.agentId
        : undefined;
      const pairContainsCurrentAgent = lastMessageSenderId !== undefined && thirdPartySubjectId !== undefined && (lastMessageSenderId === event.agentId || thirdPartySubjectId === event.agentId);
      const branchPairCounterpart = pairContainsCurrentAgent ? (lastMessageSenderId === event.agentId ? thirdPartySubjectId : lastMessageSenderId) : undefined;
      const pairAlreadyInBranch = replied !== undefined && targetConversationStatus === "active" && targetIsLastMessage && !participantReply && branchPairCounterpart !== undefined
        ? (await this.options.persistence.conversationBranchContainsPair?.(event.agentId, replied.id, branchPairCounterpart)) ?? false
        : false;
      const branch = decidePeerConversationBranch({
        ...(targetConversationStatus === undefined ? {} : { targetConversationStatus }),
        ...(replied === undefined ? {} : { participantReply, targetIsLastMessage }),
        activePeerConversationCount: activeCount,
        pairAlreadyInBranch,
        pairContainsCurrentAgent,
        ...(event.payload.senderKind === "peer" && this.options.peerConversationMaxActive !== undefined ? { maxActive: this.options.peerConversationMaxActive } : {})
      });
      if (branch === "blocked") {
        eventLogger.log("info", "peer_conversation.branch_blocked", { conversationId: replied?.id, repliedTo, targetConversationStatus, pairContainsCurrentAgent, pairAlreadyInBranch });
        const blockedInput = { ...input, conversation: undefined };
        const blockedReason = targetConversationStatus === "inactive"
          ? "返信先Conversationがinactiveのため、新しい会話を開始しない"
          : pairAlreadyInBranch
            ? "同じpairのConversationが分岐系統に既にあるため、新しい会話を開始しない"
            : "Conversationの途中分岐またはactive上限のため返信しない";
        return await this.#completeWithoutConversation(message, event, blockedInput, persistentState, observationGate, receiptPreclaimed, eventLogger, blockedReason);
      }
      if (branch === "continue" && replied !== undefined) {
        input = { ...input, conversation: { status: "active", ...(typeof event.payload.peerName === "string" ? { counterpart: event.payload.peerName } : {}) } };
        activeConversationId = replied.id;
        const targetCorrelationId = replied.id.startsWith(`${event.agentId}:`) ? replied.id.slice(event.agentId.length + 1) : undefined;
        if (targetCorrelationId !== undefined && event.correlationId !== targetCorrelationId) event = { ...event, correlationId: targetCorrelationId };
      } else {
        if (input.conversation?.status === "active") input = { ...input, conversation: undefined };
        if (event.correlationId !== message.id) event = { ...event, correlationId: message.id };
      }
    }
    const socialStart = event.kind === "message-received" && (observationGate?.decision === "engage" || event.payload.addressing === "direct");
    if (input.conversation === undefined && socialStart) {
      input = { ...input, conversation: { status: "candidate" } };
    }
    let peerTarget: PeerCandidate | undefined;
    let idleSubjectId: string | undefined;
    let idleRouteHandled = false;
    let conversationRouteAudit: ConversationRouteAudit | undefined;
    if (event.payload.targetKind === "idle" && input.conversation === undefined && this.options.idleConversationGate !== undefined && this.options.persistence.resumableConversations !== undefined) {
      try {
        const routed = await this.options.idleConversationGate.decide(input, this.options.peers ?? [], signal);

        const original = routed.candidate;
        if (routed.candidate !== undefined && original !== undefined) {
          input = { ...input, conversation: { status: "active", counterpart: routed.candidate.peerName } };
          activeConversationId = original.conversationId;
          const peer = (this.options.peers ?? []).find(({ agentId }) => agentId === original.peerAgentId) ?? (this.options.peers ?? []).find(({ displayName }) => displayName === routed.candidate?.peerName);
          peerTarget = peer === undefined ? undefined : { ...peer, ...(original.replyTo === undefined ? {} : { replyTo: original.replyTo }) };
          idleSubjectId = original.peerAgentId ?? peer?.agentId;
          idleRouteHandled = true;
          conversationRouteAudit = { decision: "resume", candidateIndex: routed.decision.decision === "resume" ? routed.decision.candidateIndex : 0, peerName: routed.candidate.peerName, reason: routed.decision.reason, modelCalls: 1, retrievalCount: 0 };
          eventLogger.log("info", "idle_conversation_gate.resumed", { peerName: routed.candidate.peerName });
        } else if (routed.decision.decision === "initiate" && routed.peer !== undefined) {
          const peer = routed.peer;
          input = { ...input, conversation: { status: "candidate", counterpart: peer.displayName } };
          peerTarget = peer;
          idleSubjectId = peer.agentId;
          idleRouteHandled = true;
          conversationRouteAudit = { decision: "initiate", peerName: peer.displayName, reason: routed.decision.reason, modelCalls: 1, retrievalCount: 0 };
          eventLogger.log("info", "idle_conversation_gate.initiated", { peerName: peer.displayName });
        } else if (routed.decision.decision === "ignore") {
          idleRouteHandled = true;
          conversationRouteAudit = { decision: "ignore", reason: routed.decision.reason, modelCalls: 1, retrievalCount: 0 };
          eventLogger.log("info", "idle_conversation_gate.ignored", { reason: routed.decision.reason });
        }
      } catch (error) {
        idleRouteHandled = true;
        conversationRouteAudit = { decision: "ignore", reason: "Idle Conversation Gate failed", modelCalls: 0, retrievalCount: 0, failureReason: error instanceof Error ? error.message.slice(0, 1_000) : String(error).slice(0, 1_000) };
        eventLogger.log("warn", "idle_conversation_gate.failed", { ...errorLogContext(error) });
      }
    }
    if (!idleRouteHandled && event.kind !== "message-received" && input.conversation === undefined && this.options.peerInitiationGate !== undefined && (this.options.peers?.length ?? 0) > 0) {
      let initiated: Awaited<ReturnType<PeerInitiationGate["decide"]>> | undefined;
      try {
        initiated = await this.options.peerInitiationGate.decide(input, this.options.peers ?? [], signal);
      } catch (error) {
        eventLogger.log("warn", "peer_initiation_gate.failed", { ...errorLogContext(error) });
      }
      if (initiated?.peer !== undefined) {
        const peer = initiated.peer;
        try {
          input = { ...input, conversation: { status: "candidate", counterpart: peer.displayName } };
          peerTarget = peer;
          idleSubjectId = peer.agentId;
          eventLogger.log("info", "peer_initiation_gate.initiated", { peerName: peer.displayName });
        } catch (error) {
          return this.#completeWithoutConversation(message, event, input, persistentState, observationGate, receiptPreclaimed, eventLogger, error instanceof Error ? error.message.slice(0, 1_000) : String(error).slice(0, 1_000));
        }
      }
    }
    const currentPeerSubjectId = idleSubjectId ?? peerTarget?.agentId;
    const subjectId = event.payload.targetKind === "idle" ? currentPeerSubjectId ?? userMainSubjectId : currentPeerSubjectId;
    if (subjectId !== undefined && typeof event.payload.subjectId !== "string") {
      const subjectEvent: DomainEvent = { ...event, payload: { ...event.payload, subjectId } };
      const reloaded = await this.options.persistence.loadInput(subjectEvent);
      const previousConversation = input.conversation;
      const reloadedCore = { ...reloaded };
      Reflect.deleteProperty(reloadedCore, "persistentState");
      Reflect.deleteProperty(reloadedCore, "conversationId");
      Reflect.deleteProperty(reloadedCore, "attentionCandidatePool");
      Reflect.deleteProperty(reloadedCore, "subjectAliases");
      input = { ...reloadedCore, ...(previousConversation === undefined ? {} : { conversation: previousConversation }) };
      if ("attentionCandidatePool" in reloaded) attentionCandidatePool = reloaded.attentionCandidatePool;
      if ("subjectAliases" in reloaded) subjectAliases = reloaded.subjectAliases;
      if ("persistentState" in reloaded) persistentState = reloaded.persistentState;
      event = subjectEvent;
    }
    const logger = eventLogger.child({ runId: input.run.runId });
    logger.log("info", "context.loaded", { memoryCount: input.memories.length, otherPersonModelCount: input.otherPersonModels.length, availableToolCount: input.availableTools.length });
    let result: AgentRunResult;
    let pendingConcernLifecycle: { readonly kind: "formation" } | { readonly kind: "due"; readonly experience: { readonly summary: string; readonly facts: readonly string[] }; readonly evidence: readonly string[] } | undefined;
    try {
      if (event.payload.targetKind === "concern-due" && this.options.concernLifecycle !== undefined) {
        const payload = event.payload as { readonly experienceSummaries?: unknown; readonly evidenceMemoryIds?: unknown };
        const summaries = Array.isArray(payload.experienceSummaries) ? payload.experienceSummaries.filter((value): value is string => typeof value === "string") : [];
        const evidence = Array.isArray(payload.evidenceMemoryIds) ? payload.evidenceMemoryIds.filter((value): value is string => typeof value === "string") : [];
        const experience = { summary: (summaries.join(" / ") || input.observation.summary).slice(0, 800), facts: [] as string[] };
        pendingConcernLifecycle = { kind: "due", experience, evidence };
        result = { output: { desire: { focus: "関心を再検討した", intention: "rest" }, action: { type: "no-external-action", reason: "ConcernLifecycleが再検討する" } }, toolExecutions: [] };
      } else if (event.payload.targetKind === "concern-formation" && !persistentState.concerns.some((concern) => concern.status === "active") && this.options.concernLifecycle !== undefined) {
        pendingConcernLifecycle = { kind: "formation" };
        result = {
          output: { desire: { focus: "関心を形成する", intention: "rest" }, action: { type: "no-external-action", reason: "ConcernLifecycle.createが現在の関心を形成する" } },
          toolExecutions: []
        };
      } else if (event.payload.targetKind === "concern-formation") {
        result = { output: { desire: { focus: "既存の関心を続ける", intention: "rest" }, action: { type: "no-external-action", reason: "active Concernがあるため形成しない" } }, toolExecutions: [] };
      } else {
        if (event.kind === "message-received" && event.payload.addressing === "direct" && this.options.prediction?.beforeResponse !== undefined) {
          try {
            const prepared = await this.options.prediction.beforeResponse({ event, input }, signal);
            if (prepared !== undefined) {
              const context = input.predictionContext ?? { agentId: input.run.agentId, memoryCandidates: [] };
              input = {
                ...input,
                predictionContext: {
                  ...context,
                  previousPrediction: { id: `pre:${input.run.runId}`, createdAt: event.occurredAt, output: prepared.prediction },
                  ...(prepared.g3 === undefined ? {} : {
                    g3: { findings: [...prepared.g3.findings], hypotheses: [...prepared.g3.hypotheses], evaluations: [...(prepared.g3.evaluations ?? [])] },
                    g3Summary: [...prepared.g3.findings.map((finding) => `finding: ${finding}`), ...prepared.g3.hypotheses.map((hypothesis) => `hypothesis: ${hypothesis}`)].join("\n").slice(0, 4_000)
                  })
                }
              };
              input = { ...input, rewardSignals: [...applyCurrentPredictionRewardSignals(input.rewardSignals, input.predictionContext)] };
              input = { ...input, attentionCandidates: [...refreshPredictionAttentionCandidate(attentionCandidatePool ?? input.attentionCandidates, input.rewardSignals ?? [], input.predictionContext)] };
            }
          } catch (error) { logger.log("warn", "prediction.before_response_failed", { ...errorLogContext(error) }); }
        }
        if (this.options.desireSelector !== undefined) {
          const selection = await this.options.desireSelector.select(input, signal);
          input = { ...input, desire: selection.desire, desirePolicy: selection.policy, expressionPolicy: selection.expressionPolicy };
        }
        logger.log("info", "agent_core.started");
        result = await this.options.harness.run(input, signal);
      }
    }
    catch (error) {
      const toolExecutions = error instanceof DomainError && typeof error.cause === "object" && error.cause !== null && "toolExecutions" in error.cause && Array.isArray(error.cause.toolExecutions) ? error.cause.toolExecutions as ToolExecutionRecord[] : [];
      await this.options.persistence.recordFailure(message, event, input, error, toolExecutions, observationGate);
      logger.log("error", "agent_core.failed", { ...errorLogContext(error), elapsedMs: Date.now() - startedAt, toolExecutionCount: toolExecutions.length });
      throw error;
    }
    const output = result.output;
    if (input.desire !== undefined) result = { ...result, output: { ...result.output, desire: input.desire } };
    logger.log("info", "agent_core.completed", { actionType: output.action.type, elapsedMs: Date.now() - startedAt, toolExecutionCount: result.toolExecutions.length });
    const subject = typeof event.payload.subjectId === "string" ? event.payload.subjectId : input.personKnowingProfile?.subjectId;
    const activeConcern = input.state.concerns.find(({ status }) => status === "active");
    const subjectLabels = new Set<string>();
    const addSubjectLabel = (value: unknown): void => {
      if (typeof value !== "string") return;
      const trimmed = value.trim().slice(0, 240);
      if (trimmed !== "") subjectLabels.add(trimmed);
    };
    const observationContent = typeof input.observation.content === "object" && input.observation.content !== null ? input.observation.content as Record<string, unknown> : {};
    addSubjectLabel(event.payload.peerName);
    addSubjectLabel(event.payload.subjectId);
    addSubjectLabel(input.conversation?.counterpart);
    addSubjectLabel(observationContent.peerName);
    addSubjectLabel(input.observation.actor?.id);
    addSubjectLabel(input.personKnowingProfile?.subjectId);
    for (const field of input.personBasicKnowledge?.fields ?? []) {
      if (field.field === "callName" && field.status === "known") addSubjectLabel(field.value);
    }
    if (event.payload.senderKind === "human" || input.personBasicKnowledge?.subjectKind === "user") {
      addSubjectLabel("ユーザー");
      addSubjectLabel("user");
    }
    if (event.payload.senderKind === "peer" || input.personBasicKnowledge?.subjectKind === "peer") addSubjectLabel("相手");
    const targetContext = {
      agentId: event.agentId,
      eventId: event.id,
      ...(subject === undefined ? {} : { subjectId: subject }),
      ...(activeConcern === undefined ? {} : { activeConcernId: activeConcern.id, activeConcernFocus: activeConcern.focus }),
      ...(subjectLabels.size === 0 ? {} : { subjectLabels: [...subjectLabels] }),
      ...(subjectAliases === undefined ? {} : { subjectAliases })
    };
    const update = applyEmotionEvent({
      agentId: event.agentId,
      eventId: event.id,
      occurredAt: event.occurredAt,
      episodes: input.emotionEpisodes,
      ...(result.assessment?.emotions === undefined ? {} : { appraisals: result.assessment.emotions }),
      ...(result.assessment?.emotionResolutions === undefined ? {} : { resolutions: result.assessment.emotionResolutions }),
      ...(input.futureProximity === undefined ? {} : { futureProximity: input.futureProximity }),
      processAppraisals: processStateEmotionAppraisals(input.processState, input.desire?.intention, input.desire?.focus),
      resolveTargetId: (target, phase) => phase === "resolution" && target.targetKind === "event" ? undefined : resolveEmotionTargetId(targetContext, target),
      newId: () => this.options.ids.next()
    });
    const outgoing = typeof outgoingFor === "function" ? outgoingFor(output.action, input, peerTarget, event.correlationId) : outgoingFor;
    const committed = await this.options.persistence.commit(message, event, input, result, update, outgoing, subject === undefined ? [] : [subject], observationGate, receiptPreclaimed, conversationRouteAudit, activeConversationId);
    logger.log("info", "event.committed", { commitResult: committed, emotionChangeCount: update.changed.length, outgoingCount: outgoing.length, elapsedMs: Date.now() - startedAt });
    if (committed === "committed" && pendingConcernLifecycle !== undefined && this.options.concernLifecycle !== undefined) {
      try {
        if (pendingConcernLifecycle.kind === "formation") {
          await this.options.concernLifecycle.create({ agentId: event.agentId, trigger: "concern-formation", observation: { summary: input.observation.summary, facts: input.observation.facts }, eventId: event.id, emotionEpisodes: update.episodes, ...(formationMemories === undefined ? {} : { contextMemories: formationMemories }), now: event.occurredAt }, signal);
        } else {
          const closed = await this.options.concernLifecycle.deactivate({ agentId: event.agentId, trigger: "concern-due", experience: pendingConcernLifecycle.experience, emotionEpisodes: update.episodes, now: event.occurredAt, ...(pendingConcernLifecycle.evidence.length === 0 ? {} : { evidenceMemoryIds: pendingConcernLifecycle.evidence }) }, signal);
          if (closed.closed) await this.options.concernLifecycle.create({ agentId: event.agentId, parentConcernId: closed.concernId, previousCloseReason: closed.reason, trigger: "concern-due", experience: pendingConcernLifecycle.experience, eventId: event.id, ...(closed.emotionEpisodes === undefined ? {} : { emotionEpisodes: closed.emotionEpisodes }), now: event.occurredAt }, signal);
        }
      } catch (error) { logger.log("warn", "concern_lifecycle.after_commit_failed", { ...errorLogContext(error) }); }
    }
    if (committed === "committed" && this.options.experienceIntegration !== undefined) {
      try { await this.options.experienceIntegration.enqueue({ agentId: event.agentId, sourceEvent: event, sourceRunId: input.run.runId, input, result, emotionEpisodes: update.episodes }); }
      catch (error) { logger.log("warn", "experience_integration.enqueue_failed_after_commit", { ...errorLogContext(error) }); }
    }
    if (committed === "committed" && this.options.prediction !== undefined) {
      const predictionStartedAt = Date.now();
      try {
        await this.options.prediction.afterResponse({ event, input }, signal);
      } catch (error) {
        logger.log("warn", "prediction.failed_after_commit", { elapsedMs: Date.now() - predictionStartedAt, ...errorLogContext(error) });
      }
    }
    return output.action;
  }

  async #completeWithoutConversation(message: MessageEnvelope, event: DomainEvent, input: AgentCoreInput, persistentState: CurrentAgentState, observationGate: ObservationGateAudit | undefined, receiptPreclaimed: boolean, logger: Logger, reason: string): Promise<AgentAction> {
    const result: AgentRunResult = { output: { desire: { focus: "会話の目的を定める", intention: "rest" }, action: { type: "no-external-action", reason } }, toolExecutions: [] };
    const update = applyEmotionEvent({ agentId: event.agentId, eventId: event.id, occurredAt: event.occurredAt, episodes: input.emotionEpisodes, ...(input.futureProximity === undefined ? {} : { futureProximity: input.futureProximity }), newId: () => this.options.ids.next() });
    const subject = typeof event.payload.subjectId === "string" ? event.payload.subjectId : undefined;
    const committed = await this.options.persistence.commit(message, event, input, result, update, [], subject === undefined ? [] : [subject], observationGate, receiptPreclaimed);
    logger.log("info", "conversation.not_started", { eventId: event.id, reason, commitResult: committed });
    return result.output.action;
  }
}

export class OutboxDispatcher {
  constructor(private readonly persistence: RuntimePersistence, private readonly queue: MessageQueue, private readonly logger: Logger = noopLogger) {}
  async dispatch(limit = 100): Promise<number> {
    const loadStartedAt = Date.now();
    let pending: readonly PendingOutput[];
    try {
      pending = await this.persistence.pendingOutbox(limit);
    } catch (error) {
      this.logger.log("error", "outbox.pending_load_failed", { operation: "database-select", elapsedMs: Date.now() - loadStartedAt, ...errorLogContext(error) });
      throw error;
    }
    let sent = 0;
    for (const item of pending) {
      const logger = this.logger.child({ messageId: item.envelope.id, destination: item.envelope.destination, correlationId: item.envelope.correlationId });
      logger.log("info", "outbox.delivery_started");
      const publishStartedAt = Date.now();
      try {
        await this.queue.publish(item.envelope);
      } catch (error) {
        logger.log("error", "outbox.queue_publish_failed", { operation: "queue-publish", elapsedMs: Date.now() - publishStartedAt, ...errorLogContext(error) });
        throw error;
      }
      const markStartedAt = Date.now();
      try {
        await this.persistence.markOutboxSent(item.envelope.id);
      } catch (error) {
        logger.log("error", "outbox.sent_mark_failed", { operation: "database-update", elapsedMs: Date.now() - markStartedAt, ...errorLogContext(error) });
        throw error;
      }
      logger.log("info", "outbox.delivery_completed", { elapsedMs: Date.now() - publishStartedAt });
      sent += 1;
    }
    return sent;
  }
}
