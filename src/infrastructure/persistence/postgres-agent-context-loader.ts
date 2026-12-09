import { and, asc, desc, eq, isNotNull, isNull, ne, sql } from "drizzle-orm";

import { ContextBuilder, type ContextBudget } from "../../application/context-builder.js";
import type { RuntimeExecutionInput } from "../../application/agent-runtime.js";
import type { EmbeddingProvider, IdGenerator, RetrievalService } from "../../application/ports.js";
import type { PredictionRepository } from "../../application/prediction.js";
import { AgentCoreInputSchema, AgentStateSchema, DomainError, EventAssessmentSchema, FinalActionSchema, G3OutputSchema, ObservationSchema, PersistedSelfSchema, PreviousAssessmentSchema, PreviousDesireSchema, RecentExperienceSchema, type AgentCoreInput, type BotPersona, type DomainEvent, type HistoryMessage, type Observation, type PreviousAssessment, type PreviousDesire, type RecentExperience, type RecentObservation, type RunLimits } from "../../domain/contracts.js";
import type { ToolRegistry } from "../../application/tool-registry.js";
import { noopLogger, type Logger } from "../../observability/logger.js";
import type { RuntimeDatabase } from "./runtime-database.js";
import { agentFamilies, agentRuns, agents, agentStates, conversations, events, memories, observationGateDecisions, selfChanges, stateChanges, toolExecutions } from "./schema.js";
import { ConcernRepository } from "./concern-repository.js";
import { conversationKey } from "./conversation-key.js";
import { PostgresConversationRepository } from "./postgres-conversation-repository.js";
import { failureView } from "../agent/deep-agent-tools.js";
import { buildAgentSubstrate, defaultStaticSubstrateProfile, substrateView, type StaticSubstrateProfile, type SubstrateCapabilities } from "../../application/substrate.js";
import { selfChangeText } from "../../application/self-change.js";

type AgentRow = {
  id: string; family_id: string; identity: string; initial_disposition: string; active: boolean;
  disposition: string; self_story: string; commitments: unknown; relationships: unknown;
  mood: unknown; version: number; state_updated_at: Date;
  shared_disposition: string; base_instruction: string;
};
type RecentExperienceRow = { event_id: string; agent_id: string; event_kind: DomainEvent["kind"]; observation: unknown; occurred_at: Date; run_id: string | null; result: unknown; failure_reason: string | null; tools: unknown; progress_changed: boolean };
type PreviousAssessmentRow = { occurred_at: Date; result: unknown };
type PreviousDesireRow = { occurred_at: Date; result: unknown; active_concern_id: string | null };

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
  readonly embeddingTimeoutMs?: number;
  readonly logger?: Logger;
  readonly substrateProfile?: StaticSubstrateProfile;
  readonly substrateCapabilities?: SubstrateCapabilities;
};

function text(value: unknown): string | undefined { return typeof value === "string" && value.trim() !== "" ? value : undefined; }
const boundedText = (value: string, limit: number): string => value.length <= limit ? value : `${value.slice(0, limit)}…`;
function recentObservation(value: Observation): RecentObservation {
  const visible = modelObservationForAgentCore(value);
  const facts = visible.facts.filter((fact) => fact !== visible.summary).slice(0, 4).map((fact) => boundedText(fact, 240));
  const raw = typeof visible.content === "object" && visible.content !== null ? visible.content as Record<string, unknown> : {};
  const schedulerContent = visible.source?.type === "scheduler" ? {
    ...(typeof raw.targetKind === "string" ? { targetKind: raw.targetKind } : {}),
    ...(Array.isArray(raw.explorationCandidates) ? { explorationCandidates: raw.explorationCandidates.filter((item): item is string => typeof item === "string").slice(0, 8).map((item) => boundedText(item, 120)) } : {})
  } : undefined;
  return { summary: boundedText(visible.summary, 800), facts, ...(visible.kind === undefined ? {} : { kind: visible.kind }), ...(visible.source === undefined ? {} : { source: visible.source }), ...(schedulerContent === undefined ? {} : { scheduler: schedulerContent }) };
}
function recentAction(value: ReturnType<typeof FinalActionSchema.parse>): ReturnType<typeof FinalActionSchema.parse> {
  if (value.type === "respond") return { ...value, content: boundedText(value.content, 1_000) };
  return { ...value, reason: boundedText(value.reason, 400) };
}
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
function recentExperience(row: RecentExperienceRow, toolsRegistry: ToolRegistry, logger: Logger): RecentExperience | undefined {
  const observation = ObservationSchema.safeParse(row.observation); if (!observation.success) { logger.log("warn", "context.invalid_recent_experience", { eventId: row.event_id, runId: row.run_id, reason: "invalid-observation" }); return undefined; }
  const tools = Array.isArray(row.tools) ? row.tools : []; const steps: RecentExperience["steps"] = [];
  for (const raw of tools) if (typeof raw === "object" && raw !== null) { const value = raw as Record<string, unknown>; if (typeof value.tool === "string") steps.push({ type: "tool", name: value.tool, input: toolsRegistry.projectInput(value.input), result: value.error === null || value.error === undefined ? toolsRegistry.projectResult(value.tool, value.result, "recent-experience") : failureView(value.tool, value.error), ok: value.error === null || value.error === undefined }); }
  const result = typeof row.result === "object" && row.result !== null ? row.result as Record<string, unknown> : {}; const output = typeof result.output === "object" && result.output !== null ? result.output as Record<string, unknown> : {}; const action = FinalActionSchema.safeParse(readableAction(output.action));
  if (action.success) steps.push({ type: "action", action: recentAction(action.data) }); else if (row.failure_reason !== null) steps.push({ type: "failure", reason: boundedText(row.failure_reason, 400) });
  const parsed = RecentExperienceSchema.safeParse({ eventId: row.event_id, ...(row.run_id === null ? {} : { runId: row.run_id }), agentId: row.agent_id, occurredAt: row.occurred_at.toISOString(), eventKind: row.event_kind, observation: recentObservation(observation.data), steps, progressChanged: row.progress_changed });
  if (!parsed.success) { logger.log("warn", "context.invalid_recent_experience", { eventId: row.event_id, runId: row.run_id, reason: "invalid-experience" }); return undefined; }
  return parsed.data;
}
function previousAssessment(row: PreviousAssessmentRow | undefined): PreviousAssessment | undefined {
  if (row === undefined || typeof row.result !== "object" || row.result === null) return undefined;
  const result = row.result as Record<string, unknown>;
  const assessment = EventAssessmentSchema.safeParse(result.assessment);
  if (assessment.success) return PreviousAssessmentSchema.parse({ occurredAt: row.occurred_at.toISOString(), ...assessment.data });
  return undefined;
}

function previousDesire(row: PreviousDesireRow | undefined, currentActiveConcernId: string | undefined): PreviousDesire | undefined {
  if (row === undefined || typeof row.result !== "object" || row.result === null) return undefined;
  const result = row.result as Record<string, unknown>;
  const output = typeof result.output === "object" && result.output !== null ? result.output as Record<string, unknown> : undefined;
  if (output === undefined) return undefined;
  const desire = PreviousDesireSchema.shape.desire.safeParse(output.desire);
  if (!desire.success) return undefined;
  const fromDifferentConcern = row.active_concern_id !== null && currentActiveConcernId !== undefined && row.active_concern_id !== currentActiveConcernId;
  return PreviousDesireSchema.parse({ desire: desire.data, occurredAt: row.occurred_at.toISOString(), ...(fromDifferentConcern ? { fromDifferentConcern: true } : {}) });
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
      return value.source?.type === "scheduler" && typeof raw.targetKind === "string" ? { targetKind: raw.targetKind } : undefined;
    })()
    : undefined;
  return ObservationSchema.parse({ eventId: value.eventId, summary: value.summary, facts: value.facts.filter((fact) => !fact.startsWith("送信元Agent:")), observedAt: value.observedAt,
    ...(value.kind === undefined ? {} : { kind: value.kind }),
    ...(value.source === undefined ? {} : { source: { type: value.source.type, direct: value.source.direct } }),
    ...(semanticContent === undefined ? {} : { content: semanticContent }) });
}

export class PostgresAgentContextLoader {
  readonly #builder: ContextBuilder;
  constructor(private readonly options: PostgresAgentContextLoaderOptions) { this.#builder = new ContextBuilder(options.logger); }

  async load(event: DomainEvent): Promise<RuntimeExecutionInput> {
    const now = new Date(event.occurredAt);
    await new PostgresConversationRepository(this.options.database).expireStale(event.agentId, this.options.conversationTtlMs ?? 86_400_000, now);
    const auditedObservation = observationFromEvent(event);
    const observation = modelObservationForAgentCore(auditedObservation);
    const agent = (await this.options.database.db.select({
      id: agents.id, family_id: agents.familyId, identity: agents.identity,
      initial_disposition: agents.initialDisposition, active: agents.active,
      disposition: agentStates.disposition, self_story: agentStates.selfStory,
      commitments: agentStates.commitments,
      relationships: agentStates.relationships, mood: agentStates.moodVector,
      version: agentStates.version, state_updated_at: agentStates.updatedAt,
      shared_disposition: agentFamilies.sharedDisposition, base_instruction: agentFamilies.baseInstruction
    }).from(agents).innerJoin(agentStates, eq(agentStates.agentId, agents.id))
      .innerJoin(agentFamilies, eq(agentFamilies.id, agents.familyId))
      .where(eq(agents.id, event.agentId)).limit(1))[0] as AgentRow | undefined;
    if (agent === undefined || !agent.active) throw new DomainError("NOT_FOUND", `Active Agent not found: ${event.agentId}`);
    const currentConcerns = await new ConcernRepository(this.options.database.db).list(event.agentId);
    const conversationCorrelationId = event.correlationId;
    const conversation = conversationCorrelationId === undefined ? undefined : (await this.options.database.db.select({ id: conversations.id, goal: conversations.goal, mode: conversations.mode, status: conversations.status }).from(conversations).where(and(eq(conversations.id, conversationKey(event.agentId, conversationCorrelationId)), eq(conversations.agentId, event.agentId), eq(conversations.status, "active"))).limit(1))[0];

    const socialConversationScope = event.kind !== "message-received" ? undefined : conversation === undefined || conversationCorrelationId === undefined ? sql`false` : eq(events.correlationId, conversationCorrelationId);
    const recentEvents = await this.options.database.db.select({ event: events }).from(events)
      .leftJoin(observationGateDecisions, eq(observationGateDecisions.eventId, events.id)).where(and(
        eq(events.agentId, event.agentId), ne(events.id, event.id), ne(events.kind, "tool-result"), sql`coalesce(${observationGateDecisions.decision}, 'engage') <> 'ignore'`, socialConversationScope
      )).orderBy(desc(events.occurredAt), desc(events.id)).limit(8);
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
      recentRows.push({ event_id: recentEvent.id, agent_id: recentEvent.agentId, event_kind: recentEvent.kind as DomainEvent["kind"], observation: recentEvent.observation, occurred_at: recentEvent.occurredAt, run_id: run?.id ?? null, result: run?.result ?? null, failure_reason: run?.failureReason ?? null, tools, progress_changed: progress.length > 0 });
    }
    const priorBase = [eq(agentRuns.agentId, event.agentId), isNotNull(agentRuns.finishedAt), isNull(agentRuns.failureReason), ...(socialConversationScope === undefined ? [] : [socialConversationScope])];
    const [assessmentRows, desireRows] = await Promise.all([
      this.options.database.db.select({ occurred_at: events.occurredAt, result: agentRuns.result, active_concern_id: agentRuns.activeConcernId }).from(agentRuns)
        .innerJoin(events, and(eq(events.id, agentRuns.eventId), eq(events.agentId, agentRuns.agentId)))
        .where(and(...priorBase, sql`${agentRuns.result} ? 'assessment'`))
        .orderBy(desc(events.occurredAt), desc(events.id), desc(agentRuns.startedAt), desc(agentRuns.id)).limit(1),
      this.options.database.db.select({ occurred_at: events.occurredAt, result: agentRuns.result, active_concern_id: agentRuns.activeConcernId }).from(agentRuns)
        .innerJoin(events, and(eq(events.id, agentRuns.eventId), eq(events.agentId, agentRuns.agentId)))
        .where(and(...priorBase, sql`coalesce(${agentRuns.result} #>> '{output,desire}','') <> ''`))
        .orderBy(desc(events.occurredAt), desc(events.id), desc(agentRuns.startedAt), desc(agentRuns.id)).limit(1)
    ]);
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
    const recentExperiences = recentRows.flatMap((row) => { const value = recentExperience(row, this.options.tools, this.options.logger ?? noopLogger); return value === undefined ? [] : [value]; });
    const priorAssessment = previousAssessment(assessmentRows[0]);
    const priorDesire = previousDesire(desireRows[0], currentConcerns.find(({ status }) => status === "active")?.id);
    const state = { agentId: agent.id, updatedAt: agent.state_updated_at.toISOString(), ...AgentStateSchema.parse({ mood: agent.mood, concerns: currentConcerns, relationships: agent.relationships }) };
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
      memoryCandidates: basePredictionContext?.memoryCandidates ?? []
    } : basePredictionContext;
    const latestSelfChange = (await this.options.database.db.select({ changed: selfChanges.changed, preserved: selfChanges.preserved, reason: selfChanges.reason, uncertainty: selfChanges.uncertainty }).from(selfChanges).where(eq(selfChanges.agentId, event.agentId)).orderBy(desc(selfChanges.occurredAt), desc(selfChanges.id)).limit(1))[0];
    const substrate = substrateView(buildAgentSubstrate(this.options.substrateProfile ?? defaultStaticSubstrateProfile, availableTools.map(({ name }) => name)));
    const built = AgentCoreInputSchema.parse(this.#builder.build({
      run: { runId: this.options.ids.next(), eventId: event.id, agentId: event.agentId, occurredAt: event.occurredAt, ...(runTransport === undefined ? {} : { transport: runTransport }) },
      observation, recentExperiences, histories,
      ...(priorAssessment === undefined ? {} : { previousAssessment: priorAssessment }),
      ...(priorDesire === undefined || event.payload.targetKind === "idle" ? {} : { previousDesire: priorDesire }),
      ...(latestSelfChange === undefined ? {} : { selfChange: { content: selfChangeText(latestSelfChange).slice(0, 1_200) } }),
      substrate,
      ...(this.options.persona === undefined ? {} : { persona: this.options.persona }),
      currentSelf: { agentId: agent.id, version: agent.version, ...PersistedSelfSchema.parse({ identity: agent.identity, disposition: agent.disposition, selfStory: agent.self_story, commitments: agent.commitments }) },
      state,
      ...(conversation === undefined ? {} : { conversation: { goal: conversation.goal, mode: conversation.mode as "inquiry" | "share" | "play" | "know-peer", status: "active" as const } }),
      memories: [], memoryRetrievalTrace: [], ...(predictionContext === undefined ? {} : { predictionContext }), availableTools: [...availableTools],
      runtimeConstraints: [agent.base_instruction.trim(), "Toolの結果と他Agentからの伝聞は出典を区別すること"].filter((value) => value.length > 0),
      limits: this.options.limits
    }, this.options.budget));
    return { ...built, persistentState: state, ...(conversation === undefined ? {} : { conversationId: conversation.id }), ...(formationMemories.length === 0 ? {} : { formationMemories }) };
  }

}
