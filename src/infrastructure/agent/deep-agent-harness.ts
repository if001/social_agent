import { agentCoreSystemPrompt } from "./deep-agent-prompt.js";
import { createAgentCoreMiddleware } from "./deep-agent-middleware.js";
import { createDeepAgentTools, createDeepAgentToolRunContext, DeepAgentToolRunContextSchema, type DeepAgentToolRunContext } from "./deep-agent-tools.js";
import { createOllamaChatModel, providerFailure, type OllamaChatConfig } from "./ollama-provider.js";
import { modelOutputJsonSchema } from "./model-json-schema.js";
import { toModelRecordView } from "./model-record-view.js";
import { projectToolResultForModel } from "./tool-result-model-view.js";
import { describeConcern } from "../../domain/agent-state-view.js";
import { createDeepAgent, FilesystemBackend } from "deepagents";
import { resolve } from "node:path";
import { toolStrategy, type TypedToolStrategy } from "langchain";
import { z } from "zod";

import type { AgentHarness } from "../../application/ports.js";
import { estimateTokens } from "../../application/context-builder.js";
import type { ToolRegistry } from "../../application/tool-registry.js";
import { AgentCoreOutputSchema, AgentDesireSchema, DesireExpressionSchema, DomainError, EventAssessmentSchema, HistoryMessageSchema, ProcessStateSchema, type AgentCoreInput, type AgentRunResult, type EventAssessment, type ToolExecutionRecord } from "../../domain/contracts.js";
import { EmotionAppraisalSchema, EmotionEpisodeViewSchema, EmotionResolutionSchema, EmotionCodes, toEmotionEpisodeView } from "../../domain/emotion.js";
import { selectEmotionWorkingSet } from "../../application/emotion-working-set.js";
import { errorLogContext, noopLogger, type Logger } from "../../observability/logger.js";
import { logDiscardedModelFields, normalizeModelOutput } from "./model-output-normalizer.js";

type DeepAgentToolsOption = NonNullable<NonNullable<Parameters<typeof createDeepAgent>[0]>["tools"]>;

const AgentCoreFlatOutputSchema = z.object({
  emotions: z.array(EmotionAppraisalSchema).max(3).optional().describe(`今回のEventで生じた、または未解消の原因・対象を再評価した対象付き感情評価。emotionは ${EmotionCodes.join(", ")} のみ。各要素にemotion、targetKind、targetLabel、causeLabel、sourceKinds、intensity（1〜5）を持つ。なければ省略する`),
  emotionResolutions: z.array(EmotionResolutionSchema).max(5).optional().describe("今回のEventで対象や原因が解消したactiveな感情。emotion、targetKind、targetLabel、causeLabelを指定する。なければ省略する"),
  actionType: z.enum(["respond", "no-external-action"]).describe("今回確定するAction。発話するならrespond、発話しないならno-external-actionを選ぶ。拒否、保留、実行しない通知も、相手に言うならrespond本文として表す。他のエージェントから直接話しかけられた場合は、replyだけを理由にせず、会話目的を進める新しい問い・事実・反論・依頼・自分の動機がなければno-external-actionを選ぶ。自分宛でない共有投稿では、具体的な未解決の問い、実質的な反論・訂正・新事実、長期的な関心や約束の次行為を変える差分、自発的な遊び・感情・表現がなければno-external-actionを選ぶ。自律的に過ごす内部イベントではrespondを必ず選ぶ。prediction-g3-resultでは、訂正・新しい問い・仮説・感情・確認要求がなければno-external-actionを選べる。新しい長期的関心を形成する内部イベントではno-external-actionを選ぶ"),
  content: z.string().trim().min(1).max(6_000).optional().describe("respondで配送する唯一の本文。拒否、保留、非実行を伝える場合も本文として書く。respondでは必須。内部判断、管理情報、Schema、ID、Tool traceを含めない。既定は2〜3文・120文字以内、句点は最大3つ。明示的な説明・比較・手順・レポート要求がある場合だけ長くし、その場合も最初の2文で結論を言う"),
  recipient: z.enum(["user", "channel", "peer"]).optional().describe("respondの返信先。省略時は今回の発話元へreplyする。userはユーザーへの返信、channelはチャンネルへの通常投稿、peerは他のエージェントへの返信。Bot名やDiscord情報は指定しない"),
  reason: z.string().trim().min(1).max(800).optional().describe("no-external-actionの内部理由。このActionでは必須。他のエージェントとの会話では、会話目的が満たされたこと、又は具体的な問い・差分・次行為・自発表現がないことを書く。ユーザーへ配送するcontentには混ぜない")
}).strict().describe("今回の感情評価・解消・Actionだけを埋める。長期記憶と相手の人物像の保存は応答後の処理へ渡す");
export const completeAgentCoreSystemPrompt = agentCoreSystemPrompt;

export const AgentCorePromptViewSchema = z.object({
  event: z.object({ kind: z.string(), occurredAt: z.string(), observation: z.unknown() }).strict(),
  self: z.object({
    character: z.string().optional(),
    values: z.string().optional(),
    communicationStyle: z.string().optional(),
    boundaries: z.string().optional(),
  }).strict(),
  desire: AgentDesireSchema.optional(),
  desirePolicy: z.string().optional(),
  expressionPolicy: DesireExpressionSchema.optional(),
  emotionEpisodes: z.array(EmotionEpisodeViewSchema).max(5).default([]),
  processState: ProcessStateSchema.optional(),
  rewardSignals: z.array(z.object({ targetKind: z.string(), targetLabel: z.string(), reason: z.string(), score: z.number() }).strict()).max(8).optional(),
  futureProximity: z.object({ nextScheduledAt: z.string(), approaching: z.boolean() }).strict().optional(),
  personBasicValues: z.object({
    subjectKind: z.enum(["user", "peer"]),
    values: z.record(z.string(), z.string())
  }).strict().optional(),
  persona: z.unknown().optional(),
  histories: z.array(HistoryMessageSchema).max(8).default([]),
  runtimeConstraints: z.array(z.string()),
}).strict();
export type AgentCorePromptView = z.infer<typeof AgentCorePromptViewSchema>;

export function buildAgentCorePromptView(input: AgentCoreInput): AgentCorePromptView {
  const personBasicValues = input.personBasicKnowledge === undefined
    ? undefined
    : (() => {
        const values = Object.fromEntries(input.personBasicKnowledge.fields.filter(({ status, value }) => status === "known" && value !== undefined).map(({ field, value }) => [field, value]));
        return Object.keys(values).length === 0 ? undefined : { subjectKind: input.personBasicKnowledge.subjectKind, values };
      })();
  return AgentCorePromptViewSchema.parse(toModelRecordView({
    event: { kind: input.observation.kind ?? "unknown", occurredAt: input.run.occurredAt, observation: observationForModel(input) },
    self: { ...(input.currentSelf.character === undefined ? {} : { character: input.currentSelf.character }), ...(input.currentSelf.values === undefined ? {} : { values: input.currentSelf.values }), ...(input.currentSelf.communicationStyle === undefined ? {} : { communicationStyle: input.currentSelf.communicationStyle }), ...(input.currentSelf.boundaries === undefined ? {} : { boundaries: input.currentSelf.boundaries }) },
    ...(input.desire === undefined ? {} : { desire: input.desire }),
    ...(input.desirePolicy === undefined ? {} : { desirePolicy: input.desirePolicy }),
    ...(input.expressionPolicy === undefined ? {} : { expressionPolicy: input.expressionPolicy }),
    emotionEpisodes: selectEmotionWorkingSet(input.emotionEpisodes).map(toEmotionEpisodeView),
    ...(input.processState === undefined ? {} : { processState: input.processState }),
    ...(input.rewardSignals === undefined ? {} : { rewardSignals: input.rewardSignals }),
    ...(input.futureProximity === undefined ? {} : { futureProximity: input.futureProximity }),
    ...(personBasicValues === undefined ? {} : { personBasicValues }),
    ...(input.persona === undefined ? {} : { persona: input.persona }),
    histories: input.histories ?? [],
    runtimeConstraints: input.runtimeConstraints,
  }));
}

type AgentCoreResponseFormat = TypedToolStrategy<z.infer<typeof AgentCoreFlatOutputSchema>>;

export const AgentCoreModelOutputJsonSchema = modelOutputJsonSchema(AgentCoreFlatOutputSchema);
export const agentCoreStructuredOutputRepairMessage = "最終出力がSchema不一致です。通常Tool、本文、Markdown、action objectは返さず、構造化出力専用Toolを1回だけ呼んでください。actionTypeがrespondなら唯一の本文をcontentへ書き、配送先は必要な場合だけrecipientへuser、channel又はpeerで書いてください。省略時はEvent発話元へのreplyです。Bot名をrecipientへ書かず、同時に複数配送しません。emotionsは今回のEventで生じた、または未解消の原因・対象を再評価した感情評価を対象・原因・発生源・強度つきで指定し、emotionResolutionsは今回解消した既存感情を指定します。no-external-actionならreasonを指定してください。";

function domainOutputFromFlat(value: unknown): unknown {
  const parsed = AgentCoreFlatOutputSchema.safeParse(value);
  if (!parsed.success) return value;
  const flat = parsed.data;
  const action = flat.actionType === "respond" ? { type: flat.actionType, content: flat.content, ...(flat.recipient === undefined ? {} : { recipient: flat.recipient }) } : { type: flat.actionType, reason: flat.reason };
  return {
    ...(flat.emotions === undefined ? {} : { emotions: flat.emotions }),
    ...(flat.emotionResolutions === undefined ? {} : { emotionResolutions: flat.emotionResolutions }),
    action
  };
}

const AgentCoreDecisionSchema = AgentCoreOutputSchema.extend({
  emotions: EventAssessmentSchema.shape.emotions,
  emotionResolutions: EventAssessmentSchema.shape.emotionResolutions
}).strict();

function decisionResult(value: z.infer<typeof AgentCoreDecisionSchema>): { readonly output: AgentRunResult["output"]; readonly assessment?: EventAssessment } {
  const { emotions, emotionResolutions, ...output } = value;
  const assessment = emotions === undefined && emotionResolutions === undefined
    ? undefined
    : EventAssessmentSchema.parse({ ...(emotions === undefined ? {} : { emotions }), ...(emotionResolutions === undefined ? {} : { emotionResolutions }) });
  return { output, ...(assessment === undefined ? {} : { assessment }) };
}

type ReusableDeepAgent = {
  invoke(
    input: { readonly messages: readonly { readonly role: "user"; readonly content: string }[] },
    options: { readonly signal: AbortSignal; readonly recursionLimit: number; readonly context: DeepAgentToolRunContext; readonly callbacks?: readonly unknown[] }
  ): Promise<{ readonly structuredResponse?: unknown; readonly messages?: unknown }>;
};

export type ReusableDeepAgentFactoryOptions = {
  readonly model: ReturnType<typeof createOllamaChatModel>;
  readonly tools: DeepAgentToolsOption;
  readonly systemPrompt: string;
  readonly responseFormat: AgentCoreResponseFormat;
  readonly contextSchema: typeof DeepAgentToolRunContextSchema;
  readonly middleware: readonly unknown[];
};

export type ReusableDeepAgentFactory = (options: ReusableDeepAgentFactoryOptions) => ReusableDeepAgent;

export type DeepAgentResult = { readonly structuredResponse?: unknown; readonly messages?: unknown; readonly toolExecutions?: readonly ToolExecutionRecord[]; readonly modelCalls?: number; readonly graphSteps?: number };
export type { EventAssessment } from "../../domain/contracts.js";
export type DeepAgentInvokeOptions = { readonly signal: AbortSignal; readonly recursionLimit: number; readonly maxModelCalls: number; readonly maxExplorationModelCalls?: number; readonly agentId: string; readonly runId: string; readonly eventId: string; readonly eventKind?: AgentCoreInput["observation"]["kind"]; readonly eventTargetKind?: string | undefined; readonly subjectId?: string | undefined; readonly concernDueFocusId?: string | undefined; readonly concernDueEvidenceMemoryIds?: string[] | undefined; readonly maxToolCalls: number; readonly transport?: AgentCoreInput["run"]["transport"] };
export interface DeepAgentInvoker {
  invoke(input: { readonly messages: readonly { readonly role: "user"; readonly content: string }[] }, options: DeepAgentInvokeOptions): Promise<DeepAgentResult>;
}

export type DeepAgentHarnessOptions = {
  readonly invoker: DeepAgentInvoker;
  readonly registeredToolNames: ReadonlySet<string>;
  readonly toolRegistry?: ToolRegistry;
  readonly maxRepairs?: number;
  readonly logger?: Logger;
  readonly graphRecursionLimit?: number;
};

export const DEFAULT_AGENT_GRAPH_RECURSION_LIMIT = 256;

/** Observes LangGraph's own superstep metadata; it is not derived from budgets. */
export class GraphStepCollector {
  name = "AgentGraphStepCollector";
  readonly #steps = new Set<number>();
  handleChainStart(_chain: unknown, _inputs: unknown, _runId: string, _runType?: string, _tags?: string[], metadata?: Record<string, unknown>): void { const step = metadata?.langgraph_step; if (typeof step === "number") this.#steps.add(step); }
  get count(): number { return this.#steps.size; }
  get highest(): number | undefined { return this.#steps.size === 0 ? undefined : Math.max(...this.#steps); }
}

// ContextBuilder may retain 4,500 tokens of Agent context. Production Tool
// schemas and the system/final-action contracts require roughly 3,500 more.
export const MAX_MODEL_INPUT_TOKENS = 8_000;
type ModelCallBudget = { readonly total: number; readonly components: Readonly<Record<string, number>> };
export function modelCallInputBudget(messages: readonly unknown[], tools: readonly unknown[]): ModelCallBudget {
  // Concrete calls receive the final Action schema as a bound Tool. Counting it
  // again as an output schema rejects valid inputs without reflecting provider usage.
  const components = { messages: estimateTokens(messages), tools: estimateTokens(tools) };
  return { total: Object.values(components).reduce((sum, value) => sum + value, 0), components };
}
export function modelInputBudget(input: AgentCoreInput, content: string): { readonly total: number; readonly components: Readonly<Record<string, number>> } {
  const components = {
    systemPrompt: estimateTokens(completeAgentCoreSystemPrompt),
    messages: estimateTokens([{ role: "user", content }]),
    tools: estimateTokens(input.availableTools),
    outputSchema: estimateTokens(AgentCoreModelOutputJsonSchema)
  };
  return { total: Object.values(components).reduce((sum, value) => sum + value, 0), components };
}

function errorToolExecutions(error: unknown): readonly ToolExecutionRecord[] {
  if (!(error instanceof Error) || typeof error.cause !== "object" || error.cause === null || !("toolExecutions" in error.cause) || !Array.isArray(error.cause.toolExecutions)) return [];
  return error.cause.toolExecutions as ToolExecutionRecord[];
}
function errorModelCalls(error: unknown): number {
  if (!(error instanceof Error) || typeof error.cause !== "object" || error.cause === null || !("modelCalls" in error.cause) || typeof error.cause.modelCalls !== "number") return 0;
  return error.cause.modelCalls;
}
function hasGraphRecursionError(value: unknown, seen = new Set<object>()): boolean {
  if (typeof value !== "object" || value === null || seen.has(value)) return false;
  seen.add(value);
  if (value instanceof Error && (value.name === "GraphRecursionError" || /Recursion limit of \d+ reached/u.test(value.message))) return true;
  const record = value as Record<string, unknown>;
  return hasGraphRecursionError(record.cause, seen) || hasGraphRecursionError(record.providerError, seen);
}
function repairToolEvidence(executions: readonly ToolExecutionRecord[], registry: ToolRegistry | undefined): readonly unknown[] {
  return executions.slice(-8).map((execution) => ({
    tool: execution.name,
    ok: execution.ok,
    ...(execution.ok
      ? { result: projectToolResultForModel(execution.name, execution.result ?? null, registry, "recent-experience") }
      : { error: projectToolResultForModel(execution.name, { error: execution.error ?? "Tool failed" }, undefined, "recent-experience") })
  }));
}
/** Removes Runtime-only record fields from fixed model input. Tool Result
 * wording is handled by the shared Tool Result renderer. */
export const agentCoreModelView = toModelRecordView;
const USER_RESPONSE_FALLBACK = "申し訳ありません。応答の形式を処理できませんでした。もう一度お試しください。";
function recoverUserStringAction(raw: unknown, input: AgentCoreInput): AgentRunResult["output"] | undefined {
  if ((input.observation.kind !== "message-received" && input.observation.kind !== "user-message") || typeof raw !== "object" || raw === null || !("action" in raw) || typeof raw.action !== "string") return undefined;
  const actionText = raw.action.trim();
  let action: unknown;
  if (actionText.startsWith("{")) {
    try { action = JSON.parse(actionText); } catch { action = undefined; }
  }
  if (action === undefined) {
    const content = actionText.length === 0 || ["respond", "response", "reply"].includes(actionText.toLowerCase()) ? USER_RESPONSE_FALLBACK : actionText;
    action = { type: "respond", content };
  }
  const recovered = AgentCoreOutputSchema.safeParse({ action });
  return recovered.success ? recovered.data : undefined;
}

function isIdleEvent(input: AgentCoreInput): boolean {
  const content = input.observation.content;
  return input.observation.kind === "internal" && typeof content === "object" && content !== null && "targetKind" in content && content.targetKind === "idle";
}

function eventTargetKind(input: AgentCoreInput): string | undefined {
  const content = input.observation.content;
  return typeof content === "object" && content !== null && "targetKind" in content && typeof content.targetKind === "string" ? content.targetKind : undefined;
}

function concernDueRuntimeBinding(input: AgentCoreInput): { readonly focusId: string; readonly evidenceMemoryIds: string[] } | undefined {
  const content = input.observation.content;
  if (eventTargetKind(input) !== "concern-due" || typeof content !== "object" || content === null || !("focusConcernId" in content) || typeof content.focusConcernId !== "string") return undefined;
  return { focusId: content.focusConcernId, evidenceMemoryIds: "evidenceMemoryIds" in content && Array.isArray(content.evidenceMemoryIds) ? content.evidenceMemoryIds.filter((value): value is string => typeof value === "string") : [] };
}

function observationForModel(input: AgentCoreInput): AgentCoreInput["observation"] {
  if (eventTargetKind(input) !== "concern-due" || typeof input.observation.content !== "object" || input.observation.content === null) return input.observation;
  const content = { ...(input.observation.content as Record<string, unknown>) };
  delete content.focusConcernId;
  delete content.evidenceMemoryIds;
  delete content.batchIds;
  return { ...input.observation, content };
}

export class DeepAgentHarness implements AgentHarness {
  readonly #maxRepairs: number;
  constructor(private readonly options: DeepAgentHarnessOptions) { this.#maxRepairs = options.maxRepairs ?? 0; }

  async run(input: AgentCoreInput, signal: AbortSignal): Promise<AgentRunResult> {
    const inputToolNames = new Set(input.availableTools.map(({ name }) => name));
    for (const name of inputToolNames) if (!this.options.registeredToolNames.has(name)) throw new DomainError("VALIDATION", `Unknown tool: ${name}`);
    for (const name of this.options.registeredToolNames) if (!inputToolNames.has(name)) throw new DomainError("VALIDATION", `Registered tool is missing from Agent Core input: ${name}`);
    const timeout = AbortSignal.timeout(input.limits.deadlineMs);
    const combined = AbortSignal.any([signal, timeout]);
    let raw: unknown; let validationIssues: unknown; const observedToolExecutions: ToolExecutionRecord[] = []; let consumedModelCalls = 0;
    const maxAttempts = this.#maxRepairs + 1;
    const budgetResult = (modelCalls: number, repairs: number) => ({ limits: { deadlineMs: input.limits.deadlineMs, maxSteps: input.limits.maxSteps, maxToolCalls: input.limits.maxToolCalls }, consumed: { modelCalls, toolCalls: observedToolExecutions.length, repairs } });
    const logger = (this.options.logger ?? noopLogger).child({ agentId: input.run.agentId, eventId: input.run.eventId, runId: input.run.runId });
    const promptInput = buildAgentCorePromptView(input);
    attempts: for (let attempt = 0; attempt < maxAttempts && consumedModelCalls < input.limits.maxSteps; attempt += 1) {
      try {
        logger.log("info", "agent_core.model_attempt_started", { attempt: attempt + 1, repair: attempt > 0 });
        const content = attempt === 0
          ? JSON.stringify({ promptVersion: "agent-core-v3-ja", input: promptInput })
          : JSON.stringify({ instruction: "元の入力Contextと今回のTool結果を根拠に、直前の無効な出力をAgent Coreのフラット出力Schemaへ適合するよう修正してください。新しい調査や通常Tool呼び出しは行わず、構造化出力専用Toolを1件だけ呼び出してください。action objectは出力せず、actionTypeと、そのActionに必要なcontent、recipient、reasonだけをトップレベルへ出力してください。Contextを推測せず、与えられた内容だけを使ってください。", input: promptInput, toolEvidence: repairToolEvidence(observedToolExecutions, this.options.toolRegistry), outputSchema: AgentCoreModelOutputJsonSchema, validationIssues, invalidOutput: agentCoreModelView(raw) });
        const modelBudget = modelInputBudget(input, content);
        logger.log("info", "agent_core.model_input_budget", { estimatedTokens: modelBudget.total, budgetComponents: JSON.stringify(modelBudget.components) });
        if (modelBudget.total > MAX_MODEL_INPUT_TOKENS) logger.log("warn", "agent_core.model_input_budget_exceeded", { estimatedTokens: modelBudget.total, warningThreshold: MAX_MODEL_INPUT_TOKENS, budgetComponents: JSON.stringify(modelBudget.components) });
        const remainingModelCalls = input.limits.maxSteps - consumedModelCalls;
        const attemptToolCalls = attempt === 0 ? input.limits.maxToolCalls : 0;
        // A structured-output attempt may need one call to switch out of Tool use
        // and one repair call. Keep these two calls inside the total model budget.
        const finalizationReserveModelCalls = Math.min(2, remainingModelCalls);
        const exploratoryModelCalls = remainingModelCalls - finalizationReserveModelCalls;
        const recursionLimit = this.options.graphRecursionLimit ?? DEFAULT_AGENT_GRAPH_RECURSION_LIMIT;
        const binding = concernDueRuntimeBinding(input);
        const result = await this.options.invoker.invoke({ messages: [{ role: "user", content }] }, { signal: combined, recursionLimit, maxModelCalls: remainingModelCalls, maxExplorationModelCalls: exploratoryModelCalls, agentId: input.run.agentId, runId: input.run.runId, eventId: input.run.eventId, eventKind: input.observation.kind, ...(eventTargetKind(input) === undefined ? {} : { eventTargetKind: eventTargetKind(input) }), ...(input.personKnowingProfile?.subjectId === undefined ? {} : { subjectId: input.personKnowingProfile.subjectId }), ...(binding === undefined ? {} : { concernDueFocusId: binding.focusId, concernDueEvidenceMemoryIds: binding.evidenceMemoryIds }), maxToolCalls: attemptToolCalls, ...(input.run.transport === undefined ? {} : { transport: input.run.transport }) });
        const invokedModelCalls = result.modelCalls ?? 1;
        if (invokedModelCalls > remainingModelCalls) throw new DomainError("LIMIT_EXCEEDED", "Invoker exceeded the total model call budget", { cause: { modelCalls: invokedModelCalls, toolExecutions: result.toolExecutions ?? [] } });
        consumedModelCalls += invokedModelCalls;
        observedToolExecutions.push(...(result.toolExecutions ?? []));
        raw = result.structuredResponse;
        const normalized = normalizeModelOutput(AgentCoreDecisionSchema, raw);
        logDiscardedModelFields(logger, "agent_core.unknown_fields_discarded", normalized, { attempt: attempt + 1 });
        const parsed = AgentCoreDecisionSchema.safeParse(normalized.value);
        if (parsed.success) {
          const decision = decisionResult(parsed.data);
          if (isIdleEvent(input) && decision.output.action.type === "no-external-action") {
            validationIssues = [{ code: "custom", message: "idle Eventではno-external-actionを選べません。不十分ならrespondでその旨を伝えてください", path: ["actionType"] }];
            logger.log("warn", "agent_core.idle_silence_rejected", { attempt: attempt + 1 });
            continue;
          }
          logger.log("info", "agent_core.model_attempt_completed", { attempt: attempt + 1, modelCalls: consumedModelCalls, maxToolCalls: input.limits.maxToolCalls, graphSteps: result.graphSteps, recursionLimit });
          return { ...decision, toolExecutions: observedToolExecutions, budget: budgetResult(consumedModelCalls, attempt) };
        }
        validationIssues = parsed.error.issues.map(({ code, message, path }) => ({ code, message, path }));
        logger.log("warn", "agent_core.output_invalid", { attempt: attempt + 1, issueCount: Array.isArray(validationIssues) ? validationIssues.length : 0 });
      } catch (error) {
        consumedModelCalls += errorModelCalls(error);
        observedToolExecutions.push(...errorToolExecutions(error));
        const remainingModelCalls = input.limits.maxSteps - consumedModelCalls;
        if (hasGraphRecursionError(error) && !combined.aborted && remainingModelCalls > 0) {
          logger.log("warn", "agent_core.graph_recursion_recovery_started", { modelCalls: consumedModelCalls, toolCalls: observedToolExecutions.length, remainingModelCalls });
          const recoveryContent = JSON.stringify({
            instruction: "通常の探索は上限で停止しました。以下の入力と、ここまでに得たTool結果だけを根拠に、追加の通常Toolを呼び出さず、構造化出力専用Toolを1回だけ呼んで最終Actionを返してください。情報が足りない場合は推測せず、respondでその旨を伝えるか、適切ならno-external-actionを選んでください。",
            input: promptInput,
            toolEvidence: repairToolEvidence(observedToolExecutions, this.options.toolRegistry),
            outputSchema: AgentCoreModelOutputJsonSchema
          });
          try {
            const binding = concernDueRuntimeBinding(input);
            const recovery = await this.options.invoker.invoke({ messages: [{ role: "user", content: recoveryContent }] }, { signal: combined, recursionLimit: 8, maxModelCalls: 1, maxExplorationModelCalls: 0, agentId: input.run.agentId, runId: input.run.runId, eventId: input.run.eventId, eventKind: input.observation.kind, ...(eventTargetKind(input) === undefined ? {} : { eventTargetKind: eventTargetKind(input) }), ...(input.personKnowingProfile?.subjectId === undefined ? {} : { subjectId: input.personKnowingProfile.subjectId }), ...(binding === undefined ? {} : { concernDueFocusId: binding.focusId, concernDueEvidenceMemoryIds: binding.evidenceMemoryIds }), maxToolCalls: 0, ...(input.run.transport === undefined ? {} : { transport: input.run.transport }) });
            const recoveryModelCalls = recovery.modelCalls ?? 1;
            if (recoveryModelCalls > remainingModelCalls) throw new DomainError("LIMIT_EXCEEDED", "Recovery invoker exceeded the reserved final model call", { cause: { modelCalls: recoveryModelCalls, toolExecutions: recovery.toolExecutions ?? [] } });
            consumedModelCalls += recoveryModelCalls;
            observedToolExecutions.push(...(recovery.toolExecutions ?? []));
            raw = recovery.structuredResponse;
            const normalized = normalizeModelOutput(AgentCoreDecisionSchema, raw);
            logDiscardedModelFields(logger, "agent_core.unknown_fields_discarded", normalized, { attempt: attempt + 1 });
            const parsed = AgentCoreDecisionSchema.safeParse(normalized.value);
            if (parsed.success) {
              const decision = decisionResult(parsed.data);
              if (!(isIdleEvent(input) && decision.output.action.type === "no-external-action")) {
                logger.log("info", "agent_core.graph_recursion_recovery_completed", { modelCalls: consumedModelCalls, toolCalls: observedToolExecutions.length });
                return { ...decision, toolExecutions: observedToolExecutions, budget: budgetResult(consumedModelCalls, attempt + 1) };
              }
              validationIssues = [{ code: "custom", message: "idle Eventではno-external-actionを選べません", path: ["actionType"] }];
            } else validationIssues = parsed.error.issues.map(({ code, message, path }) => ({ code, message, path }));
            logger.log("warn", "agent_core.graph_recursion_recovery_invalid", { issueCount: Array.isArray(validationIssues) ? validationIssues.length : 0 });
            break attempts;
          } catch (recoveryError) {
            consumedModelCalls += errorModelCalls(recoveryError);
            observedToolExecutions.push(...errorToolExecutions(recoveryError));
            throw providerFailure("Agent", recoveryError, combined, { providerError: recoveryError, priorProviderError: error, toolExecutions: observedToolExecutions, modelCalls: consumedModelCalls, budget: budgetResult(consumedModelCalls, attempt + 1) });
          }
        }
        throw providerFailure("Agent", error, combined, { providerError: error, toolExecutions: observedToolExecutions, modelCalls: consumedModelCalls, budget: budgetResult(consumedModelCalls, 0) });
      }
    }
    const recovered = recoverUserStringAction(raw, input);
    if (recovered !== undefined) {
      (this.options.logger ?? noopLogger).child({ agentId: input.run.agentId, eventId: input.run.eventId, runId: input.run.runId }).log("warn", "agent_core.string_action_recovered", { modelCalls: consumedModelCalls });
      return { output: recovered, toolExecutions: observedToolExecutions, budget: budgetResult(consumedModelCalls, this.#maxRepairs) };
    }
    throw new DomainError(consumedModelCalls >= input.limits.maxSteps ? "LIMIT_EXCEEDED" : "VALIDATION", `Agent returned invalid structured output after ${String(consumedModelCalls)} model calls: ${JSON.stringify(validationIssues)}`, { cause: { toolExecutions: observedToolExecutions, budget: budgetResult(consumedModelCalls, Math.max(0, Math.min(this.#maxRepairs, consumedModelCalls - 1))) } });
  }
}

export type OllamaDeepAgentConfig = OllamaChatConfig & { readonly toolRegistry?: ToolRegistry; readonly logger?: Logger; readonly now?: () => Date; readonly agentFactory?: ReusableDeepAgentFactory; readonly modelFactory?: typeof createOllamaChatModel; readonly skillsRoot?: string };

export async function checkOllamaChatCapability(config: Pick<OllamaDeepAgentConfig, "apiKey" | "baseUrl" | "model">, fetcher: typeof fetch = fetch): Promise<void> {
  let response: Response;
  try { response = await fetcher(new URL("/api/tags", config.baseUrl), { headers: { Authorization: `Bearer ${config.apiKey}` } }); }
  catch (error) { throw new DomainError("EXTERNAL", "Ollama capability check failed", { cause: error }); }
  if (!response.ok) throw new DomainError("EXTERNAL", `Ollama capability check returned HTTP ${String(response.status)}`);
  const body: unknown = await response.json().catch((error: unknown) => { throw new DomainError("EXTERNAL", "Ollama capability response was invalid", { cause: error }); });
  const models: unknown[] = typeof body === "object" && body !== null && "models" in body && Array.isArray(body.models) ? body.models as unknown[] : [];
  const available = models.some((entry) => typeof entry === "object" && entry !== null && "name" in entry && entry.name === config.model);
  // Ollama Cloud models are callable without appearing in the local /api/tags list.
  if (!available && !config.model.endsWith(":cloud")) throw new DomainError("VALIDATION", `Configured Ollama chat model is unavailable: ${config.model}`);
}

export function createDefaultDeepAgentFactory(skillsRoot: string, deepAgent: typeof createDeepAgent = createDeepAgent): ReusableDeepAgentFactory {
  return (options) => {
    const backend = new FilesystemBackend({ rootDir: skillsRoot, virtualMode: true });
    return deepAgent({
      model: options.model,
      tools: options.tools,
      systemPrompt: options.systemPrompt,
      responseFormat: options.responseFormat,
      contextSchema: options.contextSchema,
      middleware: options.middleware as NonNullable<NonNullable<Parameters<typeof createDeepAgent>[0]>["middleware"]>,
      backend,
      skills: ["/"]
    }) as unknown as ReusableDeepAgent;
  };
}

export function createOllamaDeepAgentInvoker(config: OllamaDeepAgentConfig): DeepAgentInvoker {
  const model = (config.modelFactory ?? createOllamaChatModel)({ ...config, think: "high" });
  const logger = config.logger ?? noopLogger;
  const now = config.now ?? (() => new Date());
  const tools = config.toolRegistry === undefined ? [] : createDeepAgentTools(config.toolRegistry, now, logger, (name, value) => projectToolResultForModel(name, value, config.toolRegistry, "immediate"));
  const middleware = [createAgentCoreMiddleware(config.toolRegistry, logger, now)];
  const factory: ReusableDeepAgentFactory = config.agentFactory ?? createDefaultDeepAgentFactory(config.skillsRoot ?? resolve(process.cwd(), "skills"));
  const responseFormat = toolStrategy(AgentCoreModelOutputJsonSchema, { handleError: (error) => {
    logger.log("warn", "agent_core.structured_output_invalid", errorLogContext(error));
    return agentCoreStructuredOutputRepairMessage;
  } }) as unknown as AgentCoreResponseFormat;
  const agent = factory({ model, tools: tools as DeepAgentToolsOption, systemPrompt: completeAgentCoreSystemPrompt, responseFormat, contextSchema: DeepAgentToolRunContextSchema, middleware });
  return {
    async invoke(input, options) {
      const context = createDeepAgentToolRunContext({
        agentId: options.agentId,
        runId: options.runId,
        eventId: options.eventId,
        eventKind: options.eventKind,
        eventTargetKind: options.eventTargetKind,
        ...(options.subjectId === undefined ? {} : { subjectId: options.subjectId }),
        ...(options.concernDueFocusId === undefined ? {} : { concernDueFocusId: options.concernDueFocusId, concernDueEvidenceMemoryIds: options.concernDueEvidenceMemoryIds ?? [] }),
        maxModelCalls: options.maxModelCalls,
        ...(options.maxExplorationModelCalls === undefined ? {} : { maxExplorationModelCalls: options.maxExplorationModelCalls }),
        maxToolCalls: Math.min(25, options.maxToolCalls),
        signal: options.signal,
        ...(options.transport === undefined ? {} : { transport: options.transport })
      });
      const graphSteps = new GraphStepCollector();
      try {
        const result = await agent.invoke({ messages: [...input.messages] }, { signal: options.signal, recursionLimit: options.recursionLimit, context, callbacks: [graphSteps] });
        logger.child({ agentId: options.agentId, eventId: options.eventId, runId: options.runId }).log("info", "agent_core.graph_steps", { graphSteps: graphSteps.count, highestGraphStep: graphSteps.highest, recursionLimit: options.recursionLimit });
        const normalized = normalizeModelOutput(AgentCoreFlatOutputSchema, result.structuredResponse);
        const flat = AgentCoreFlatOutputSchema.safeParse(normalized.value);
        // Test adapters and an internal compatibility boundary may already
        // return the Domain action shape. Only project actual flat model output.
        let structuredResponse = result.structuredResponse;
        if (flat.success) {
          logDiscardedModelFields(logger.child({ agentId: options.agentId, eventId: options.eventId, runId: options.runId }), "agent_core.unknown_fields_discarded", normalized);
          structuredResponse = domainOutputFromFlat(flat.data);
        }
        return { structuredResponse, messages: result.messages, toolExecutions: context.collector.executions, modelCalls: Math.max(1, context.collector.modelCallCount), graphSteps: graphSteps.count };
      } catch (error) {
        logger.child({ agentId: options.agentId, eventId: options.eventId, runId: options.runId }).log("warn", "agent_core.graph_steps", { graphSteps: graphSteps.count, highestGraphStep: graphSteps.highest, recursionLimit: options.recursionLimit, reachedLimit: hasGraphRecursionError(error) });
        throw new DomainError("EXTERNAL", "Deep Agent invocation failed", { cause: { providerError: error, toolExecutions: context.collector.executions, modelCalls: Math.max(1, context.collector.modelCallCount), graphSteps: graphSteps.count } });
      }
    }
  };
}
