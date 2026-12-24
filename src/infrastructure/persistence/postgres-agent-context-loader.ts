import { and, asc, desc, eq, gt, isNotNull, isNull, ne, sql } from "drizzle-orm";

import { ContextBuilder, type ContextBudget } from "../../application/context-builder.js";
import { buildContinuousDriveCandidates, buildRewardSignals } from "../../application/continuous-drive-attention.js";
import { selectEventEmotionWorkingSet } from "../../application/emotion-target-context.js";
import { unfilledPersonModelAspects } from "../../application/person-model.js";
import type { RuntimeExecutionInput } from "../../application/agent-runtime.js";
import type { EmbeddingProvider, IdGenerator, RetrievalService } from "../../application/ports.js";
import type { PredictionRepository } from "../../application/prediction.js";
import { AgentCoreInputSchema, AgentStateSchema, DomainError, FinalActionSchema, G3OutputSchema, ObservationSchema, PersonBasicKnowledgeViewSchema, PersonBasicFieldSchema, personBasicAskPolicy, personBasicStable, type PersonBasicField, type Memory, type AgentCoreInput, type BotPersona, type DomainEvent, type HistoryMessage, type Observation, type RunLimits } from "../../domain/contracts.js";
import type { ToolRegistry } from "../../application/tool-registry.js";
import { noopLogger, type Logger } from "../../observability/logger.js";
import type { RuntimeDatabase } from "./runtime-database.js";
import { agentFamilies, agentRuns, agents, agentStates, concernActivities, conversations, eventExperiences, events, experienceIntegrations, memories, observationGateDecisions, personBasicKnowledge, scheduledTasks, selfChanges, stateChanges, toolExecutions } from "./schema.js";
import { ConcernRepository } from "./concern-repository.js";
import { conversationKey } from "./conversation-key.js";
import { userMainSubjectId } from "../../application/canonical-subject.js";
import { PostgresConversationRepository } from "./postgres-conversation-repository.js";
import { selfChangeText } from "../../application/self-change.js";
import { buildAgentSubstrate, defaultStaticSubstrateProfile, substrateView, type StaticSubstrateProfile, type SubstrateCapabilities } from "../../application/substrate.js";
import { PostgresPersonKnowingProfileService } from "./postgres-person-knowing-profile.js";
import { PostgresPersonModelRepository } from "./postgres-person-model.js";
import { PostgresPersonTopicClusterRepository } from "./postgres-person-topic-cluster.js";
import { PostgresEmotionEpisodeRepository } from "./postgres-emotion-episode.js";
import { failureView } from "../agent/deep-agent-tools.js";
import { buildProcessState } from "../../application/process-state.js";

type AgentRow = {
  id: string; family_id: string; active: boolean;
  version: number; state_updated_at: Date;
};
type RecentExperienceRow = { event_id: string; agent_id: string; event_kind: DomainEvent["kind"]; observation: unknown; occurred_at: Date; run_id: string | null; result: unknown; failure_reason: string | null; tools: unknown; progress_changed: boolean; concern_unresolved: boolean; experience_memory_count: number };

export type PostgresAgentContextLoaderOptions = {
  readonly database: RuntimeDatabase;
  readonly ids: IdGenerator;
  readonly embedding: EmbeddingProvider;
  readonly tools: ToolRegistry;
  readonly budget: ContextBudget;
  readonly limits: RunLimits;
  readonly persona?: BotPersona;
  readonly predictionRepository?: PredictionRepository;
  readonly retrievalService?: RetrievalService;
  readonly retrievalLimit?: number;
  readonly conversationTtlMs?: number;
  readonly reconsiderationStaleMs?: number;
  readonly embeddingTimeoutMs?: number;
  readonly logger?: Logger;
  readonly attentionWeights?: import("../../domain/contracts.js").AttentionWeights;
  readonly substrateProfile?: StaticSubstrateProfile;
  readonly substrateCapabilities?: SubstrateCapabilities;
};

function text(value: unknown): string | undefined { return typeof value === "string" && value.trim() !== "" ? value : undefined; }
const boundedText = (value: string, limit: number): string => value.length <= limit ? value : `${value.slice(0, limit)}…`;
function readableAction(value: unknown): unknown {
  if (typeof value !== "object" || value === null) return value;
  const record = value as Record<string, unknown>;
  if (record.type !== "respond") return value;
  if (typeof record.content === "string") return { type: "respond", content: record.content, ...(record.recipient === "user" || record.recipient === "channel" ? { recipient: record.recipient } : {}) };
  const peer = typeof record.peer === "object" && record.peer !== null ? record.peer as Record<string, unknown> : undefined;
  const observed = typeof record.observedReply === "object" && record.observedReply !== null ? record.observedReply as Record<string, unknown> : undefined;
  const content = typeof observed?.content === "string" ? observed.content : typeof peer?.content === "string" ? peer.content : undefined;
  if (content === undefined) return value;
  return { type: "respond", content };
}
function transport(event: DomainEvent): AgentCoreInput["run"]["transport"] {
  const value = event.payload.transport;
  if (typeof value !== "object" || value === null) return undefined;
  const expiresAt = "expiresAt" in value ? value.expiresAt : undefined; const replyTo = "replyTo" in value ? value.replyTo : undefined;
  if (typeof expiresAt !== "string") return undefined;
  return { expiresAt, ...(typeof replyTo === "string" ? { replyTo } : {}) };
}

export function observationFromEvent(event: DomainEvent): Observation {
  const message = text(event.payload.text) ?? text(event.payload.reportedContent) ?? text(event.payload.instruction) ?? text(event.payload.reason);
  const sender = text(event.payload.senderAgentId);
  const summary = message ?? `${event.kind} event`;
  const suppliedFacts = Array.isArray(event.payload.facts) ? event.payload.facts.filter((value): value is string => typeof value === "string" && value.trim() !== "") : [];
  const facts = [message, sender === undefined ? undefined : `送信元Agent: ${sender}`, ...suppliedFacts].filter((value): value is string => value !== undefined);
  const actorId = text(event.payload.actorId) ?? sender;
  const actorType = event.payload.actorType === "human" || event.payload.actorType === "agent" || event.payload.actorType === "tool" || event.payload.actorType === "system" ? event.payload.actorType : undefined;
  const sourceType = event.payload.sourceType === "terminal" || event.payload.sourceType === "discord" || event.payload.sourceType === "agent" || event.payload.sourceType === "tool" || event.payload.sourceType === "scheduler" || event.payload.sourceType === "system" ? event.payload.sourceType : "unknown";
  const provenance = typeof event.payload.provenance === "object" && event.payload.provenance !== null ? event.payload.provenance as Record<string, unknown> : undefined;
  const direct = event.payload.addressing === "observed" ? false : event.kind !== "external" && event.kind !== "tool-result";
  return { eventId: event.id, summary, facts, observedAt: event.occurredAt, kind: event.kind, ...(actorId === undefined ? {} : { actor: { id: actorId, type: actorType ?? "unknown" } }), source: { type: sourceType, ...(typeof event.payload.sourceId === "string" ? { id: event.payload.sourceId } : {}), direct }, content: event.payload, context: { transport: event.payload.transport ?? null }, ...(provenance === undefined ? {} : { provenance }), ...(event.causationId === undefined ? {} : { causationId: event.causationId }), ...(event.correlationId === undefined ? {} : { correlationId: event.correlationId }) };
}

/** Event audit keeps transport identifiers; Agent Core only receives their semantic view. */
/** Removes transport identities and audit-only payload from the Agent Core view. */
export function modelObservationForAgentCore(value: Observation): Observation {
  const semanticContent = typeof value.content === "object" && value.content !== null
    ? (() => { const raw = value.content as Record<string, unknown>;
      if (value.kind === "message-received" && (raw.senderKind === "human" || raw.senderKind === "peer") && (raw.addressing === "direct" || raw.addressing === "observed")) return {
        senderKind: raw.senderKind,
        addressing: raw.addressing,
        ...(raw.senderKind === "peer" && typeof raw.peerName === "string" ? { peerName: raw.peerName } : {}),
        ...(typeof raw.addressedTo === "string" && ["self", "user", "peer", "channel", "unknown"].includes(raw.addressedTo) ? { addressedTo: raw.addressedTo } : {}),
        ...(typeof raw.replyTo === "object" && raw.replyTo !== null && typeof (raw.replyTo as Record<string, unknown>).speakerName === "string" && typeof (raw.replyTo as Record<string, unknown>).addressedTo === "string" ? { replyTo: { speakerName: (raw.replyTo as Record<string, unknown>).speakerName, addressedTo: (raw.replyTo as Record<string, unknown>).addressedTo } } : {})
      };
      return (value.kind === "internal" || value.kind === "system") && typeof raw.targetKind === "string" ? { targetKind: raw.targetKind } : undefined;
    })()
    : undefined;
  return ObservationSchema.parse({ eventId: value.eventId, summary: value.summary, facts: value.facts.filter((fact) => !fact.startsWith("送信元Agent:")), observedAt: value.observedAt,
    ...(value.kind === undefined ? {} : { kind: value.kind }),
    ...(value.source === undefined ? {} : { source: { type: value.source.type, direct: value.source.direct } }),
    ...(semanticContent === undefined ? {} : { content: semanticContent }) });
}

export class PostgresGateSummaryReader {
  constructor(private readonly database: RuntimeDatabase) {}
  async recent(agentId: string, excludeEventId: string, limit: number): Promise<readonly { readonly summary: string; readonly occurredAt: string }[]> {
    const rows = await this.database.db.select({ summary: eventExperiences.summary, occurredAt: eventExperiences.occurredAt }).from(eventExperiences).innerJoin(events, eq(events.id, eventExperiences.eventId)).where(and(eq(events.agentId, agentId), ne(events.id, excludeEventId), ne(events.kind, "tool-result"))).orderBy(desc(eventExperiences.occurredAt), desc(eventExperiences.eventId)).limit(limit);
    return rows.flatMap(({ summary, occurredAt }) => summary.trim() === "" || occurredAt === null ? [] : [{ summary, occurredAt: occurredAt.toISOString() }]);
  }
}

export class PostgresAgentContextLoader {
  readonly #builder: ContextBuilder;
  readonly #personKnowing: PostgresPersonKnowingProfileService;
  readonly #personModels: PostgresPersonModelRepository;
  constructor(private readonly options: PostgresAgentContextLoaderOptions) {
    this.#builder = new ContextBuilder(options.logger);
    this.#personModels = new PostgresPersonModelRepository(options.database, options.ids, () => new Date());
    this.#personKnowing = new PostgresPersonKnowingProfileService(options.database, this.#personModels, new PostgresPersonTopicClusterRepository(options.database));
  }

  async load(event: DomainEvent, overrides?: { readonly conversation?: AgentCoreInput["conversation"] }): Promise<RuntimeExecutionInput> {
    const now = new Date(event.occurredAt);
    const nextScheduled = (await this.options.database.db.select({ executeAt: scheduledTasks.executeAt }).from(scheduledTasks).where(and(eq(scheduledTasks.agentId, event.agentId), eq(scheduledTasks.status, "scheduled"), gt(scheduledTasks.executeAt, now))).orderBy(asc(scheduledTasks.executeAt), asc(scheduledTasks.id)).limit(1))[0];
    const futureProximity = nextScheduled === undefined ? undefined : { nextScheduledAt: nextScheduled.executeAt.toISOString(), approaching: nextScheduled.executeAt.getTime() - now.getTime() <= 24 * 60 * 60 * 1_000 };
    await new PostgresConversationRepository(this.options.database).expireStale(event.agentId, this.options.conversationTtlMs ?? 86_400_000, now);
    const auditedObservation = observationFromEvent(event);
    const observation = modelObservationForAgentCore(auditedObservation);
    const agent = (await this.options.database.db.select({
      id: agents.id, family_id: agents.familyId, active: agents.active,
      version: agentStates.version, state_updated_at: agentStates.updatedAt
    }).from(agents).innerJoin(agentStates, eq(agentStates.agentId, agents.id))
      .where(eq(agents.id, event.agentId)).limit(1))[0] as AgentRow | undefined;
    if (agent === undefined || !agent.active) throw new DomainError("NOT_FOUND", `Active Agent not found: ${event.agentId}`);
    const currentConcerns = await new ConcernRepository(this.options.database.db).list(event.agentId);
    const emotionEpisodes = await new PostgresEmotionEpisodeRepository({ db: this.options.database.db }).listAll(event.agentId, ["active", "residual"]);
    const latestSelfChange = (await this.options.database.db.select({ changed: selfChanges.changed, preserved: selfChanges.preserved, reason: selfChanges.reason, uncertainty: selfChanges.uncertainty }).from(selfChanges).where(eq(selfChanges.agentId, event.agentId)).orderBy(desc(selfChanges.occurredAt), desc(selfChanges.id)).limit(1))[0];
    const metacognition = {
      ...(latestSelfChange === undefined ? {} : { selfChange: selfChangeText(latestSelfChange).slice(0, 1_200) }),
      substrate: substrateView(buildAgentSubstrate(this.options.substrateProfile ?? defaultStaticSubstrateProfile, this.options.tools.definitions().map(({ name }) => name), this.options.substrateCapabilities)).description
    };
    const conversationCorrelationId = event.correlationId;
    const conversation = conversationCorrelationId === undefined ? undefined : (await this.options.database.db.select({ id: conversations.id, status: conversations.status }).from(conversations).where(and(eq(conversations.id, conversationKey(event.agentId, conversationCorrelationId)), eq(conversations.agentId, event.agentId), eq(conversations.status, "active"))).limit(1))[0];
    const conversationContext = overrides?.conversation ?? (conversation === undefined ? undefined : { status: "active" as const });

    const socialConversationScope = event.kind !== "message-received" ? undefined : conversation === undefined || conversationCorrelationId === undefined ? sql`false` : eq(events.correlationId, conversationCorrelationId);
    const recentEvents = await this.options.database.db.select({ event: events }).from(events)
      .leftJoin(observationGateDecisions, eq(observationGateDecisions.eventId, events.id)).where(and(
        eq(events.agentId, event.agentId), ne(events.id, event.id), ne(events.kind, "tool-result"), sql`coalesce(${observationGateDecisions.decision}, 'engage') <> 'ignore'`, socialConversationScope
      )).orderBy(desc(events.occurredAt), desc(events.id)).limit(12);
    const recentRows: RecentExperienceRow[] = [];
    for (const { event: recentEvent } of recentEvents.reverse()) {
      const run = (await this.options.database.db.select().from(agentRuns).where(and(
        eq(agentRuns.eventId, recentEvent.id), eq(agentRuns.agentId, recentEvent.agentId),
        isNotNull(agentRuns.finishedAt)
      )).orderBy(desc(agentRuns.startedAt), desc(agentRuns.id)).limit(1))[0];
      const tools = run === undefined ? [] : await this.options.database.db.select({
        tool: toolExecutions.tool, input: toolExecutions.input,
        result: toolExecutions.result, error: toolExecutions.error
      }).from(toolExecutions).where(eq(toolExecutions.runId, run.id))
        .orderBy(asc(toolExecutions.startedAt), asc(toolExecutions.id));
      const progress = run === undefined ? [] : await this.options.database.db.select({ id: stateChanges.id }).from(stateChanges).where(and(
        eq(stateChanges.runId, run.id), eq(stateChanges.target, "concerns"),
        sql`${stateChanges.before} IS DISTINCT FROM ${stateChanges.after}`
      )).limit(1);
      const concernActivityRows = await this.options.database.db.select({ kind: concernActivities.kind, reason: concernActivities.reason, direction: concernActivities.direction }).from(concernActivities).where(eq(concernActivities.eventId, recentEvent.id));
      const concernProgress = concernActivityRows.some(({ kind, reason }) => kind === "derived" || (kind === "deactivated" && reason === "satisfied"));
      const concernUnresolved = concernActivityRows.some(({ kind, direction }) => kind === "reviewed" && direction === "keep");
      const integration = (await this.options.database.db.select({ status: experienceIntegrations.status, applied: experienceIntegrations.applied }).from(experienceIntegrations).where(eq(experienceIntegrations.sourceEventId, recentEvent.id)).limit(1))[0];
      const applied = typeof integration?.applied === "object" && integration.applied !== null ? integration.applied as Record<string, unknown> : undefined;
      const memoryIds = Array.isArray(applied?.memoryIds) ? applied.memoryIds.filter((id): id is string => typeof id === "string") : [];
      const experienceMemoryCount = integration?.status === "completed" ? memoryIds.length : 0;
      recentRows.push({ event_id: recentEvent.id, agent_id: recentEvent.agentId, event_kind: recentEvent.kind as DomainEvent["kind"], observation: recentEvent.observation, occurred_at: recentEvent.occurredAt, run_id: run?.id ?? null, result: run?.result ?? null, failure_reason: run?.failureReason ?? null, tools, progress_changed: progress.length > 0 || concernProgress, concern_unresolved: concernUnresolved, experience_memory_count: experienceMemoryCount });
    }
    const processState = buildProcessState({
      eventKind: event.kind,
      recent: recentRows.map((row) => ({ eventKind: row.event_kind, result: row.result, tools: row.tools }))
    });
    const histories: HistoryMessage[] = recentRows.flatMap((row) => {
      const observation = ObservationSchema.safeParse(row.observation);
      const messages: HistoryMessage[] = [];
      if (row.event_kind === "message-received" && observation.success) {
        const content = typeof observation.data.content === "object" && observation.data.content !== null ? observation.data.content as Record<string, unknown> : {};
        messages.push({ role: content.senderKind === "peer" ? "peer" : "user", content: observation.data.summary.slice(0, 1_000), occurredAt: row.occurred_at.toISOString() });
      }
      const result = typeof row.result === "object" && row.result !== null ? row.result as Record<string, unknown> : {};
      const output = typeof result.output === "object" && result.output !== null ? result.output as Record<string, unknown> : {};
      const action = FinalActionSchema.safeParse(readableAction(output.action));
      if (action.success && action.data.type === "respond") messages.push({ role: "assistant", content: action.data.content.slice(0, 1_000), occurredAt: row.occurred_at.toISOString() });
      return messages;
    }).slice(-8);
    const state = { agentId: agent.id, updatedAt: agent.state_updated_at.toISOString(), ...AgentStateSchema.parse({ concerns: currentConcerns }) };
    const availableTools = this.options.tools.definitions();
    const formationMemories = event.payload.targetKind !== "concern-formation" || this.options.retrievalService === undefined
      ? []
      : (await this.options.retrievalService.retrieve({ agentId: event.agentId, query: observation.summary, scope: "all", limit: 4 }).catch(() => [])).map(({ content }) => ({ content }));
    const runTransport = transport(event);
    const predictionSubjectId = typeof event.payload.subjectId === "string" ? event.payload.subjectId : undefined;
    const loadedPredictionContext = this.options.predictionRepository === undefined || predictionSubjectId === undefined ? undefined : await this.options.predictionRepository.context(event.agentId, predictionSubjectId);
    const basePredictionContext = loadedPredictionContext === undefined || predictionSubjectId === undefined || loadedPredictionContext.memoryCandidates.length > 0 || this.options.retrievalService === undefined ? loadedPredictionContext : { ...loadedPredictionContext, memoryCandidates: [...await this.options.retrievalService.retrieve({ agentId: event.agentId, query: loadedPredictionContext.previousPrediction?.output.predictions.g2.candidates[0]?.content ?? observation.summary, scope: "all", subjectIds: [predictionSubjectId], subjectFilter: true, limit: 5 }).catch(() => [])] };
    const g3Output = event.payload.targetKind === "prediction-g3-result" ? G3OutputSchema.safeParse(event.payload.output) : undefined;
    const predictionContext = g3Output?.success === true ? {
      ...basePredictionContext,
      agentId: event.agentId,
      g3Summary: [...g3Output.data.findings.map((finding) => `finding: ${finding}`), ...g3Output.data.hypotheses.map((hypothesis) => `hypothesis: ${hypothesis}`)].join("\n").slice(0, 4_000),
      g3: { findings: g3Output.data.findings, hypotheses: g3Output.data.hypotheses, evaluations: g3Output.data.evaluations },
      ...(typeof event.payload.investigation === "object" && event.payload.investigation !== null && typeof (event.payload.investigation as Record<string, unknown>).target === "string" ? { reconsideration: { target: (event.payload.investigation as Record<string, unknown>).target as "previous-response" | "interpretation" | "next-user-turn", ...(typeof event.payload.previousAction === "object" && event.payload.previousAction !== null ? { previousAction: FinalActionSchema.parse(event.payload.previousAction) } : {}), ...(typeof (event.payload.investigation as Record<string, unknown>).reason === "string" ? { reason: (event.payload.investigation as Record<string, unknown>).reason as string } : {}),
        ...(typeof event.payload.sourceOccurredAt === "string" ? { sourceOccurredAt: event.payload.sourceOccurredAt, stale: new Date(event.occurredAt).getTime() - new Date(event.payload.sourceOccurredAt).getTime() > (this.options.reconsiderationStaleMs ?? 300_000) } : {}) } } : {}),
      memoryCandidates: basePredictionContext?.memoryCandidates ?? []
    } : basePredictionContext;
    const personSubjectId = typeof event.payload.subjectId === "string" ? event.payload.subjectId : undefined;
    const personBasicRows = personSubjectId === undefined ? [] : await this.options.database.db.select({ field: personBasicKnowledge.field, status: personBasicKnowledge.status, value: personBasicKnowledge.value, lastConfirmedAt: personBasicKnowledge.lastConfirmedAt }).from(personBasicKnowledge).where(and(eq(personBasicKnowledge.agentId, event.agentId), eq(personBasicKnowledge.subjectId, personSubjectId)));
    const personMemories = personSubjectId === undefined || this.options.retrievalService === undefined ? [] : await this.options.retrievalService.retrieve({ agentId: event.agentId, query: observation.summary, scope: "all", subjectIds: [personSubjectId], subjectFilter: true, limit: 5, includeHistory: true, historyLimit: 2 }).catch(() => []);
    const personBasicFields = PersonBasicFieldSchema.options.map((field) => {
      const row = personBasicRows.find((item) => item.field === field);
      return row === undefined
        ? { field, status: "unknown" as const, askPolicy: personBasicAskPolicy(field) }
        : { field, status: row.status as "unknown" | "known" | "stale", askPolicy: personBasicAskPolicy(field), ...(row.value === null ? {} : { value: row.value }), ...(row.lastConfirmedAt === null ? {} : { lastConfirmedAt: row.lastConfirmedAt.toISOString() }) };
    });
    const personBasic = personSubjectId === undefined ? undefined : PersonBasicKnowledgeViewSchema.parse({
      subjectKind: personSubjectId === userMainSubjectId ? "user" : "peer",
      stable: personBasicStable(personBasicFields),
      fields: personBasicFields
    });
    const personKnowing = personSubjectId === undefined ? undefined : await this.#personKnowing.compute(event.agentId, personSubjectId);
    const activeConcern = state.concerns.find(({ status }) => status === "active");
    const relationshipModel = personKnowing === undefined || personSubjectId === undefined ? undefined : await this.#personModels.find(event.agentId, personSubjectId);
    const personDepthLabels = personKnowing === undefined ? [] : unfilledPersonModelAspects(relationshipModel).map(({ label }) => label);
    const selfModel = await this.#personModels.find(event.agentId, event.agentId);
    const selfCharacter = selfModel?.aspects.find(({ aspect }) => aspect === "character")?.summary;
    const selfValues = selfModel?.aspects.find(({ aspect }) => aspect === "values")?.summary;
    const selfCommunication = selfModel?.aspects.find(({ aspect }) => aspect === "communicationStyle")?.summary;
    const selfBoundaries = selfModel?.aspects.find(({ aspect }) => aspect === "boundaries")?.summary;
    const toolFailureCount = recentRows.reduce((count, row) => count + (Array.isArray(row.tools) ? row.tools.filter((tool) => typeof tool === "object" && tool !== null && "error" in tool && (tool as { error?: unknown }).error != null).length : 0), 0);
    const isDirectMessage = event.kind === "message-received" && event.payload.addressing === "direct";
    const rewardSignals = buildRewardSignals({
      includePredictionError: isDirectMessage,
      experienceMemoryCount: recentRows.at(-1)?.experience_memory_count ?? 0,
      progressChanged: recentRows.at(-1)?.progress_changed === true,
      runFailure: recentRows.some((row) => row.failure_reason !== null),
      toolFailureCount,
      processState,
      ...(predictionContext === undefined ? {} : { predictionContext }),
      concernUnresolved: recentRows.at(-1)?.concern_unresolved === true,
      ...(activeConcern === undefined ? {} : { currentActivityLabel: activeConcern.focus }),
      ...(processState.lastIntention === undefined ? {} : { currentIntention: processState.lastIntention })
    });
    const currentSelf = { agentId: agent.id, version: agent.version, ...(selfCharacter === undefined ? {} : { character: selfCharacter }), ...(selfValues === undefined ? {} : { values: selfValues }), ...(selfCommunication === undefined ? {} : { communicationStyle: selfCommunication }), ...(selfBoundaries === undefined ? {} : { boundaries: selfBoundaries }) };
    const emotionWorkingSet = selectEventEmotionWorkingSet({
      observation, state, processState, currentSelf, emotionEpisodes,
      ...(personKnowing === undefined ? {} : { personKnowingProfile: personKnowing.profile }),
      ...(personBasic === undefined ? {} : { personBasicKnowledge: personBasic }),
      ...(conversationContext === undefined ? {} : { conversation: conversationContext })
    });
    const attentionSubjectId = personKnowing?.profile.subjectId ?? (personSubjectId === event.agentId ? undefined : personSubjectId);
    const attentionCandidatePool = buildContinuousDriveCandidates({
      profile: personKnowing?.profile ?? { subjectId: "", basicCoverage: 0, topicBreadth: 0, topicDepth: 0, personModelCoverage: 0 },
      nameDeficit: personKnowing?.nameDeficit ?? 0,
      basicFields: personKnowing === undefined ? [] : personBasic?.fields ?? [],
      personDepthLabels,
      ...(activeConcern === undefined ? {} : { concernFocus: activeConcern.focus }),
      emotionEpisodes: emotionWorkingSet,
      ...(rewardSignals.length === 0 ? {} : { rewardSignals }),
      ...(predictionContext === undefined ? {} : { predictionContext }),
      metacognition,
      memories: personMemories,
      histories,
      ...(selfBoundaries === undefined ? {} : { selfBoundaries }),
      ...(attentionSubjectId === undefined ? {} : { subjectId: attentionSubjectId }),
      ...(this.options.attentionWeights === undefined ? {} : { weights: this.options.attentionWeights })
    }, 16);
    const subjectAliases = (await this.options.database.db.select({ subjectId: personBasicKnowledge.subjectId, label: personBasicKnowledge.value }).from(personBasicKnowledge).where(and(eq(personBasicKnowledge.agentId, event.agentId), eq(personBasicKnowledge.field, "callName"), eq(personBasicKnowledge.status, "known"), isNotNull(personBasicKnowledge.value)))).flatMap(({ subjectId, label }) => label === null || label.trim() === "" ? [] : [{ subjectId, label: label.trim() }]);
    const attentionCandidates = attentionCandidatePool.slice(0, 3);
    const built = AgentCoreInputSchema.parse(this.#builder.build({
      run: { runId: this.options.ids.next(), eventId: event.id, agentId: event.agentId, occurredAt: event.occurredAt, ...(runTransport === undefined ? {} : { transport: runTransport }) },
      observation, histories, processState,
      ...(this.options.persona === undefined ? {} : { persona: this.options.persona }),
      currentSelf,
      state,
      emotionEpisodes: [...emotionEpisodes],
      otherPersonModels: (await this.#personModels.list(event.agentId)).filter(({ subjectId }) => subjectId !== event.agentId),
      ...(conversationContext === undefined ? {} : { conversation: conversationContext }),
      ...(personBasic === undefined ? {} : { personBasicKnowledge: personBasic }),
      ...(personKnowing === undefined ? {} : { personKnowingProfile: personKnowing.profile }),
      ...(attentionCandidates.length === 0 ? {} : { attentionCandidates: [...attentionCandidates] }),
      ...(rewardSignals.length === 0 ? {} : { rewardSignals: [...rewardSignals] }),
      metacognition,
      ...(futureProximity === undefined ? {} : { futureProximity }),
      memories: personMemories.map((item) => ({ id: item.id, agentId: event.agentId, kind: item.kind as Memory["kind"], content: item.content, occurredAt: item.occurredAt, createdAt: item.occurredAt, relatedSubjectIds: [personSubjectId ?? ""].filter((id) => id !== ""), evidenceEventIds: [], ...(item.version === undefined ? {} : { version: item.version }), ...(item.changedAt === undefined ? {} : { changedAt: item.changedAt }), ...(item.historical === true ? { historical: true } : {}) })), memoryRetrievalTrace: [], ...(predictionContext === undefined ? {} : { predictionContext }), availableTools: [...availableTools],
      runtimeConstraints: ["Toolの結果と他Agentからの伝聞は出典を区別すること", "現在のEventとMemory・派生モデルが食い違う場合、真偽を自動確定せず、時刻と出典を照合して感情評価と判断に使う"],
      limits: this.options.limits
    }, this.options.budget));
    return { ...built, persistentState: state, attentionCandidatePool, ...(subjectAliases.length === 0 ? {} : { subjectAliases }), ...(conversation === undefined ? {} : { conversationId: conversation.id }), ...(formationMemories.length === 0 ? {} : { formationMemories }) };
  }

}
