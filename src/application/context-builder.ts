import type { AgentCoreInput, BotPersona, HistoryMessage, Memory, MemoryRetrievalTrace, Observation, PredictionContext, RecentExperience } from "../domain/contracts.js";
import { noopLogger, type Logger } from "../observability/logger.js";

export type ContextBudget = { readonly maxTokens: number; readonly maxMemories: number; readonly maxSocialContexts: number };
export type ContextSource = Omit<AgentCoreInput, "memories" | "memoryRetrievalTrace"> & { readonly memories: readonly Memory[]; readonly memoryRetrievalTrace: readonly MemoryRetrievalTrace[] };
export const estimateTokens = (value: unknown): number => Math.ceil(JSON.stringify(value).length / 4);
const text = (value: string, limit: number): string => value.slice(0, limit);
const texts = (values: readonly string[], count = 16, limit = 500): string[] => values.slice(0, count).map((value) => text(value, limit));

function observation(value: Observation): Observation {
  const serializedContent = value.content === undefined ? undefined : JSON.stringify(value.content);
  const targetKind = value.kind === "internal" && typeof value.content === "object" && value.content !== null && "targetKind" in value.content && typeof value.content.targetKind === "string"
    ? value.content.targetKind
    : undefined;
  return {
    ...value,
    summary: text(value.summary, 1_000),
    facts: texts(value.facts, 8, 240),
    ...(serializedContent === undefined || serializedContent.length > 4_000 ? { content: targetKind === undefined ? undefined : { targetKind } } : {})
  };
}

function persona(value: BotPersona | undefined): BotPersona | undefined {
  if (value === undefined) return undefined;
  return { ...value, identity: { displayName: text(value.identity.displayName, 200), ...(value.identity.description === undefined ? {} : { description: text(value.identity.description, 500) }) }, communication: { language: text(value.communication.language, 100), firstPerson: text(value.communication.firstPerson, 100), tone: texts(value.communication.tone, 8, 240), responseStyle: texts(value.communication.responseStyle, 8, 240), avoid: texts(value.communication.avoid, 8, 240) } };
}

export class ContextBuilder {
  constructor(private readonly logger: Logger = noopLogger) {}
  build(source: ContextSource, budget: ContextBudget): AgentCoreInput {
    if (source.currentSelf.agentId !== source.run.agentId || source.state.agentId !== source.run.agentId) throw new Error("Context owner mismatch");
    if (source.predictionContext !== undefined && source.predictionContext.agentId !== source.run.agentId) throw new Error("Prediction context owner mismatch");
    const currentSelf = { ...source.currentSelf, identity: text(source.currentSelf.identity, 300), disposition: text(source.currentSelf.disposition, 1_200), selfStory: text(source.currentSelf.selfStory, 600), commitments: texts(source.currentSelf.commitments, 12, 400) };
    // A single active Concern is a compact, always-present action orientation.
    // Historical concerns remain Runtime state and never enter an Agent Core turn.
    const activeConcern = source.state.concerns.find(({ status }) => status === "active");
    const state = { ...source.state, concerns: activeConcern === undefined ? [] : [{ ...activeConcern, focus: text(activeConcern.focus, 240) }], relationships: source.state.relationships.slice(0, 12).map((relationship) => ({ ...relationship, description: text(relationship.description, 600) })) };
    const boundedPersona = persona(source.persona);
    const predictionContext: PredictionContext | undefined = source.predictionContext === undefined ? undefined : {
      ...source.predictionContext,
      memoryCandidates: source.predictionContext.memoryCandidates.slice(0, 5).map((item) => ({ ...item, content: text(item.content, 800) })),
      ...(source.predictionContext.previousPrediction === undefined ? {} : {
        previousPrediction: {
          ...source.predictionContext.previousPrediction,
          output: {
            ...source.predictionContext.previousPrediction.output,
            predictions: {
              g1: { candidates: source.predictionContext.previousPrediction.output.predictions.g1.candidates.map((item) => ({ ...item, content: text(item.content, 800), contextSummary: text(item.contextSummary, 500), rationale: text(item.rationale, 500) })) },
              g2: { candidates: source.predictionContext.previousPrediction.output.predictions.g2.candidates.map((item) => ({ ...item, content: text(item.content, 800), contextSummary: text(item.contextSummary, 500), rationale: text(item.rationale, 500) })) }
            },
            predictionEvaluations: source.predictionContext.previousPrediction.output.predictionEvaluations.slice(0, 2)
          }
        }
      })
    };
    const required = { run: source.run, observation: observation(source.observation), ...(predictionContext === undefined ? {} : { predictionContext }), ...(source.previousAssessment === undefined ? {} : { previousAssessment: source.previousAssessment }), ...(source.previousDesire === undefined ? {} : { previousDesire: { ...source.previousDesire, desire: { ...source.previousDesire.desire, focus: text(source.previousDesire.desire.focus, 240) } } }), ...(source.selfChange === undefined ? {} : { selfChange: source.selfChange }), ...(source.substrate === undefined ? {} : { substrate: source.substrate }), ...(boundedPersona === undefined ? {} : { persona: boundedPersona }), ...(source.conversation === undefined ? {} : { conversation: source.conversation }), currentSelf, state, runtimeConstraints: texts(source.runtimeConstraints, 16, 1_000), limits: source.limits };
    // DeepAgentHarness does not serialize `state` into the model prompt.
    const requiredForModelBudget = { ...required, state: undefined };
    let used = estimateTokens(requiredForModelBudget);
    if (used > budget.maxTokens) throw new Error(`Context budget is too small for required state: required=${String(used)}, max=${String(budget.maxTokens)}`);
    const recentCandidates = source.recentExperiences.filter(({ agentId }) => agentId === source.run.agentId).sort((a, b) => a.occurredAt.localeCompare(b.occurredAt) || a.eventId.localeCompare(b.eventId)).slice(-2);
    const recentExperiences: RecentExperience[] = [...recentCandidates];
    let recentCost = recentExperiences.reduce((sum, value) => sum + estimateTokens(value), 0);
    while (recentExperiences.length > 0 && used + recentCost > budget.maxTokens) {
      const removed = recentExperiences.shift();
      if (removed !== undefined) { recentCost -= estimateTokens(removed); this.logger.log("warn", "context.recent_experience_excluded", { agentId: source.run.agentId, eventId: removed.eventId, reason: recentExperiences.length === 0 ? "single-event-budget" : "context-budget" }); }
    }
    used += recentCost;
    const recentEventIds = new Set(recentExperiences.map(({ eventId }) => eventId));
    const duplicateMemoryIds = new Set(source.memories.filter((item) => item.agentId === source.run.agentId && item.kind === "episodic" && item.evidenceEventIds.some((id) => recentEventIds.has(id))).map(({ id }) => id));
    if (duplicateMemoryIds.size > 0) this.logger.log("info", "context.memory_duplicates_excluded", { agentId: source.run.agentId, count: duplicateMemoryIds.size });
    const selectedMemories: Memory[] = [];
    for (const item of source.memories.filter((item) => item.agentId === source.run.agentId && !duplicateMemoryIds.has(item.id)).slice(0, Math.min(5, budget.maxMemories))) {
      const bounded = { ...item, content: text(item.content, 1_200) };
      const cost = estimateTokens(bounded);
      if (used + cost <= budget.maxTokens) { selectedMemories.push(bounded); used += cost; }
    }
    const selectedIds = new Set(selectedMemories.map(({ id }) => id));
    const memoryRetrievalTrace = source.memoryRetrievalTrace.map((item) => duplicateMemoryIds.has(item.memoryId) ? { ...item, selected: false, exclusionReason: "recent-experience-duplicate" as const } : item.selected && !selectedIds.has(item.memoryId) ? { ...item, selected: false, exclusionReason: "context-budget" as const } : item);
    const histories: HistoryMessage[] = (source.histories ?? [])
      .filter(({ role }) => role === "user" || role === "assistant" || role === "peer")
      .slice(-6)
      .map((item) => ({ ...item, content: text(item.content, 1_000) }));
    return { ...required, histories, recentExperiences, memories: selectedMemories, memoryRetrievalTrace, availableTools: [...source.availableTools] };
  }
}
