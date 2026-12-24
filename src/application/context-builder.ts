import type { AgentCoreInput, BotPersona, HistoryMessage, Memory, MemoryRetrievalTrace, Observation, PredictionContext } from "../domain/contracts.js";
import { selectEmotionWorkingSet } from "./emotion-working-set.js";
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
    const currentSelf = { ...source.currentSelf, character: source.currentSelf.character === undefined ? undefined : text(source.currentSelf.character, 1_000), values: source.currentSelf.values === undefined ? undefined : text(source.currentSelf.values, 1_000), communicationStyle: source.currentSelf.communicationStyle === undefined ? undefined : text(source.currentSelf.communicationStyle, 1_000), boundaries: source.currentSelf.boundaries === undefined ? undefined : text(source.currentSelf.boundaries, 1_000) };
    // A single active Concern is a compact, always-present action orientation.
    // Historical concerns remain Runtime state and never enter an Agent Core turn.
    const activeConcern = source.state.concerns.find(({ status }) => status === "active");
    const state = { ...source.state, concerns: activeConcern === undefined ? [] : [{ ...activeConcern, focus: text(activeConcern.focus, 240) }] };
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
    const required = { run: source.run, observation: observation(source.observation), emotionEpisodes: source.emotionEpisodes.filter(({ status }) => status === "active" || status === "residual"), otherPersonModels: source.otherPersonModels.slice(0, 12).map((model) => ({ ...model, aspects: model.aspects.slice(0, 5).map((aspect) => ({ ...aspect, summary: text(aspect.summary, 1_000) })) })), ...(predictionContext === undefined ? {} : { predictionContext }), ...(boundedPersona === undefined ? {} : { persona: boundedPersona }), ...(source.conversation === undefined ? {} : { conversation: source.conversation }), ...(source.personBasicKnowledge === undefined ? {} : { personBasicKnowledge: source.personBasicKnowledge }), ...(source.personKnowingProfile === undefined ? {} : { personKnowingProfile: source.personKnowingProfile }), ...(source.attentionCandidates === undefined ? {} : { attentionCandidates: source.attentionCandidates }), ...(source.processState === undefined ? {} : { processState: source.processState }), currentSelf, state, runtimeConstraints: texts(source.runtimeConstraints, 16, 1_000), limits: source.limits, ...(source.rewardSignals === undefined ? {} : { rewardSignals: source.rewardSignals }), ...(source.metacognition === undefined ? {} : { metacognition: source.metacognition }), ...(source.futureProximity === undefined ? {} : { futureProximity: source.futureProximity }) };
    const histories: HistoryMessage[] = (source.histories ?? [])
      .filter(({ role }) => role === "user" || role === "assistant" || role === "peer")
      .slice(-6)
      .map((item) => ({ ...item, content: text(item.content, 1_000) }));
    const requiredForModelBudget = { ...required, state: undefined, otherPersonModels: undefined, emotionEpisodes: selectEmotionWorkingSet(required.emotionEpisodes) };
    let used = estimateTokens(requiredForModelBudget);
    if (used > budget.maxTokens) throw new Error(`Context budget is too small for required state: required=${String(used)}, max=${String(budget.maxTokens)}`);
    used += estimateTokens(histories);
    const selectedMemories: Memory[] = [];
    const scopedMemories = source.memories.filter((item) => item.agentId === source.run.agentId);
    const currentLimit = Math.min(5, budget.maxMemories);
    const orderedMemories = [...scopedMemories.filter((item) => item.historical !== true).slice(0, currentLimit), ...scopedMemories.filter((item) => item.historical === true).slice(0, Math.max(0, budget.maxMemories - currentLimit))];
    for (const item of orderedMemories) {
      const bounded = { ...item, content: text(item.content, 1_200) };
      const cost = estimateTokens(bounded);
      if (used + cost <= budget.maxTokens) { selectedMemories.push(bounded); used += cost; }
    }
    const selectedIds = new Set(selectedMemories.map(({ id }) => id));
    const memoryRetrievalTrace = source.memoryRetrievalTrace.map((item) => item.selected && !selectedIds.has(item.memoryId) ? { ...item, selected: false, exclusionReason: "context-budget" as const } : item);
    return { ...required, histories, memories: selectedMemories, memoryRetrievalTrace, availableTools: [...source.availableTools] };
  }
}
