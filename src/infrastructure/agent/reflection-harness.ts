import { createDeepAgent } from "deepagents";
import { toolStrategy, type TypedToolStrategy } from "langchain";
import { z } from "zod";

import { estimateTokens } from "../../application/context-builder.js";
import { reflectionConcernContext } from "../../application/reflection-concern-context.js";
import { ConcernReflectorOutputSchema, MemoryReconciliationOutputSchema, MemoryReflectorOutputSchema, RelationshipReflectorOutputSchema, PersonBasicReflectorOutputSchema, SelfReflectorOutputSchema, type ReflectionInput, type ReflectionTarget, type TargetedReflectionModel, type ReflectorResult } from "../../application/reflection.js";
import { SelfChangeReflectorOutputSchema } from "../../application/self-change.js";
import { ConcernMotiveKindsSchema, CurrentConcernFocusSchema, CurrentDispositionSchema, DomainError, type ToolExecutionRecord } from "../../domain/contracts.js";
import { errorLogContext, noopLogger, type Logger } from "../../observability/logger.js";
import { modelJsonSchema, modelOutputJsonSchema } from "./model-json-schema.js";
import { logDiscardedModelFields, normalizeModelOutput } from "./model-output-normalizer.js";
import { ToolRegistry } from "../../application/tool-registry.js";
import { createDeepAgentTools, createDeepAgentToolRunContext, DeepAgentToolRunContextSchema } from "./deep-agent-tools.js";
import { projectToolResultForModel } from "./tool-result-model-view.js";
import { createOllamaChatModel, providerFailure, type OllamaChatConfig } from "./ollama-provider.js";

type ReflectionResponseFormat = TypedToolStrategy<unknown>;

export interface ReflectionInvoker {
  invoke(messages: readonly { readonly role: "user"; readonly content: string }[], options: { readonly signal: AbortSignal; readonly recursionLimit: number; readonly agentId?: string; readonly reflectionId?: string; readonly reflectorTarget?: ReflectionTarget }): Promise<{ readonly structuredResponse?: unknown; readonly toolExecutions?: readonly ToolExecutionRecord[] }>;
}

export const MAX_REFLECTION_MODEL_INPUT_TOKENS = 8_000;
/**
 * A Reflector may read its Skill and several small evidence slices before it
 * returns its one structured delta.  This budget deliberately leaves room for
 * that final response instead of treating the fifth read as a terminal step.
 */
/** Session-wide ceiling for lightweight Reflector turns.  The runtime config
 * may lower it, but never raise it beyond the documented hard maximum. */
export const REFLECTION_MAX_MODEL_CALLS = 32;
// Reflection has no operational Tool loop, but the structured-output strategy
// may use several graph nodes while asking the model to repair invalid output.
// Keep this graph safety limit separate from the outer repair-attempt limit.
export const REFLECTION_RECURSION_LIMIT = 25;

const reflectionReadToolNames = new Set(["skill_read", "memory_search", "event_search", "retrieval_search", "relationship_search", "self_get", "interaction_context_get", "substrate_get"]);

export function reflectionStructuredOutputRepairMessageFor(target?: ReflectionTarget): string {
  if (target === "memory") return "最終出力がSchema不一致です。本文、Markdown、Action、入力metadataは返さず、構造化出力専用Toolを1回だけ呼んでください。出力は memories 配列だけで、最大4件です。5件以上の候補がある場合は重要度と根拠の強さで4件に選別してください。各 target は episodic / semantic / self-related / common-ground のいずれか一つを正確に指定し、self / user は perspective にだけ使います。保存不要なら {\"memories\":[]} を返してください。";
  if (target === "reconciliation") return "最終出力がSchema不一致です。本文、Markdown、Action、入力metadataは返さず、構造化出力専用Toolを1回だけ呼んでください。出力は changes 配列だけです。変更根拠Eventはanchorより後のものだけを指定し、変更不要なら keep を返してください。";
  if (target === "person-basic") return "最終出力がSchema不一致です。本文、Markdown、Action、入力metadataは返さず、構造化出力専用Toolを1回だけ呼んでください。claimはvalueだけを持ち、対象fieldに値が作れなければclaimを省略してください。";
  if (target === "concern") return "最終出力がSchema不一致です。本文、Markdown、Action、入力metadataは返さず、構造化出力専用Toolを1回だけ呼んでください。出力は concernChange だけです。変更不要なら concernChange を省略し、変更する場合は update または deactivate を1件だけ返してください。";
  if (target === "relationship") return "最終出力がSchema不一致です。本文、Markdown、Action、入力metadataは返さず、構造化出力専用Toolを1回だけ呼んでください。出力は personModelChanges 配列だけです。変更不要なら空配列にしてください。";
  if (target === "self") return "最終出力がSchema不一致です。本文、Markdown、Action、入力metadataは返さず、構造化出力専用Toolを1回だけ呼んでください。出力は self だけです。変更不要なら self を省略してください。感情状態は出力しません。";
  if (target === "self-change") return "最終出力がSchema不一致です。本文、Markdown、Action、入力metadataは返さず、構造化出力専用Toolを1回だけ呼んでください。selfChange は changed / preserved / reason / uncertainty だけを持つか、変更なしなら省略してください。";
  return "最終出力がSchema不一致です。本文、Markdown、Action、入力metadataは返さず、構造化出力専用Toolを1回だけ呼んでください。変更がない場合も対象schemaの空配列または省略形式を返してください。";
}

export function createOllamaReflectionInvoker(config: OllamaChatConfig, logger: Logger = noopLogger, systemPrompt: string, toolRegistry: ToolRegistry | undefined, outputSchema: z.ZodType, allowReadTools = true, reflectorTarget?: ReflectionTarget): ReflectionInvoker {
  const model = createOllamaChatModel({ ...config, think: "high" });
  const responseFormat = toolStrategy(modelOutputJsonSchema(outputSchema), { handleError: (error) => {
    logger.log("warn", "reflection.structured_output_invalid", { ...errorLogContext(error), ...(reflectorTarget === undefined ? {} : { reflectorTarget }) });
    return reflectionStructuredOutputRepairMessageFor(reflectorTarget);
  } }) as unknown as ReflectionResponseFormat;
  const subjectScoped = reflectorTarget === "relationship" || reflectorTarget === "person-basic";
  const selected = allowReadTools ? (toolRegistry?.registered() ?? []).filter(({ name }) => reflectionReadToolNames.has(name) && (!subjectScoped || name === "skill_read")) : [];
  const reflectionRegistry = new ToolRegistry(selected);
  const tools = createDeepAgentTools(reflectionRegistry, () => new Date(), logger, (name, value) => reflectionToolResultView(name, value, reflectionRegistry));
  const agent = createDeepAgent({ model, tools, systemPrompt, responseFormat, ...(tools.length === 0 ? {} : { contextSchema: DeepAgentToolRunContextSchema }) });
  return {
    async invoke(messages, options) {
      const context = createDeepAgentToolRunContext({ agentId: options.agentId ?? "reflection", runId: options.reflectionId ?? "reflection", eventId: options.reflectionId ?? "reflection", eventKind: "internal", maxModelCalls: REFLECTION_MAX_MODEL_CALLS, maxToolCalls: 12, signal: options.signal });
      try {
        const result = await agent.invoke({ messages: [...messages] }, { signal: options.signal, recursionLimit: options.recursionLimit, context }) as unknown as { readonly structuredResponse?: unknown };
        return { structuredResponse: result.structuredResponse, toolExecutions: context.collector.executions };
      } catch (error) {
        // Preserve read-only tool audit records even when the model graph or
        // schema strategy fails after a tool call.
        throw new DomainError("EXTERNAL", "Reflector invocation failed", { cause: { error, toolExecutions: context.collector.executions } });
      }
    }
  };
}

/** Reflection read Tools use the same result renderer as other Agent loops.
 * Only fixed input and structured output retain Reflection's stricter ID rule. */
export function reflectionToolResultView(name: string, value: unknown, registry: ToolRegistry): unknown {
  return projectToolResultForModel(name, value, registry, "immediate");
}

export function targetedReflectorRepairInput(input: unknown, schema: z.ZodType, validationIssues: unknown, invalidOutput: unknown): Readonly<Record<string, unknown>> {
  return {
    instruction: "直前の出力をこのReflector専用schemaへ修正する。初回と同じ固定入力だけを根拠にし、本文やMarkdownではなく構造化出力だけを返す。永続ID、局所参照、根拠IDは出力しない。通常の読み取りToolは使えない。保存不要なら、schemaで許される範囲の最小の有効出力を返す。",
    input: reflectionToolResultForModel(input),
    outputSchema: modelJsonSchema(schema),
    validationIssues,
    // An invalid structured output is still model-facing on the repair pass.
    // It can contain an accidentally echoed runtime handle, so apply the same
    // projection as fixed input and read-tool results.
    invalidOutput: reflectionToolResultForModel(invalidOutput ?? null)
  };
}

/** The repair path is model-facing too.  Do not accidentally reintroduce a
 * Runtime handle through a copied fixed input or invalid output. */
/** Fixed Reflection inputs and malformed structured outputs can contain
 * persistent IDs. They are not Tool Results, so keep them ID-free before a
 * repair prompt. Tool Result rendering uses the shared registry renderer. */
export function reflectionToolResultForModel(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(reflectionToolResultForModel);
  if (typeof value !== "object" || value === null) return value;
  const record = value as Record<string, unknown>;
  const hidden = new Set(["id", "agentId", "reflectionId", "eventId", "memoryId", "concernId", "subjectId", "evidenceEventIds", "evidenceMemoryIds", "sourceConcernId", "cursor", "nextCursor", "offset", "reconciliationAnchors", "targetSnapshots"]);
  return Object.fromEntries(Object.entries(record).flatMap(([key, nested]) => hidden.has(key) ? [] : [[key, reflectionToolResultForModel(nested)]]));
}

export { reflectionConcernContext } from "../../application/reflection-concern-context.js";

/** Relationship reflection only receives evidence that belongs to its bound subject. */
export function relationshipReflectionContext(input: Pick<ReflectionInput, "events" | "memories" | "relationshipTargets">) {
  const target = input.relationshipTargets?.[0];
  if (target === undefined) return { events: [] as ReflectionInput["events"], memories: [] as ReflectionInput["memories"] };
  const matches = (subjects: readonly string[]) => subjects.length === 1 && subjects[0] === target.subjectId;
  return {
    events: input.events.filter((event) => matches(event.subjects ?? [])),
    memories: input.memories.filter((memory) => matches(memory.subjects))
  };
}

export class TargetStructuredReflectionModel {
  constructor(private readonly invoker: ReflectionInvoker, private readonly repairInvoker: ReflectionInvoker, private readonly schema: z.ZodType, private readonly prompt: string, private readonly logger: Logger) {}
  async reflect(input: unknown, signal: AbortSignal, agentId: string, reflectionId: string): Promise<ReflectorResult> {
    let raw: unknown; let issues: unknown;
    let toolExecutions: readonly ToolExecutionRecord[] = [];
    for (let attempt = 0; attempt < 2; attempt += 1) {
      const content = attempt === 0 ? JSON.stringify(input) : JSON.stringify(targetedReflectorRepairInput(input, this.schema, issues, raw));
      if (estimateTokens([{ role: "system", content: this.prompt }, { role: "user", content }]) + estimateTokens(modelJsonSchema(this.schema)) > MAX_REFLECTION_MODEL_INPUT_TOKENS) throw new DomainError("LIMIT_EXCEEDED", `Reflector input exceeds estimated ${String(MAX_REFLECTION_MODEL_INPUT_TOKENS)} token budget`);
      let result: Awaited<ReturnType<ReflectionInvoker["invoke"]>>;
      try {
        result = await (attempt === 0 ? this.invoker : this.repairInvoker).invoke([{ role: "user", content }], { signal, recursionLimit: REFLECTION_RECURSION_LIMIT, agentId, reflectionId });
      } catch (error) {
        throw new DomainError("EXTERNAL", "Reflector invocation failed", { cause: { error, toolExecutions: [...toolExecutions, ...toolExecutionsFrom(error)] } });
      }
      toolExecutions = [...toolExecutions, ...(result.toolExecutions ?? [])];
      raw = result.structuredResponse;
      if (raw === undefined) {
        issues = [{ code: "custom", path: [], message: "Reflector returned no structured output after its Tool loop" }];
        this.logger.log("warn", "reflector.output_missing", { attempt: attempt + 1, toolExecutionCount: toolExecutions.length });
        continue;
      }
      const normalized = normalizeModelOutput(this.schema, raw);
      logDiscardedModelFields(this.logger, "reflector.unknown_fields_discarded", normalized, { attempt: attempt + 1 });
      const parsed = this.schema.safeParse(normalized.value);
      if (parsed.success) return { output: parsed.data, toolExecutions };
      issues = parsed.error.issues.map(({ code, message, path }) => ({ code, message, path }));
      this.logger.log("warn", "reflector.output_invalid", { attempt: attempt + 1, issueCount: parsed.error.issues.length });
    }
    throw new DomainError("VALIDATION", "Reflector output failed schema validation", { cause: { validationIssues: issues, toolExecutions } });
  }
}

function toolExecutionsFrom(error: unknown): readonly ToolExecutionRecord[] {
  if (!(error instanceof Error) || typeof error.cause !== "object" || error.cause === null || !("toolExecutions" in error.cause)) return [];
  const records = error.cause.toolExecutions;
  return Array.isArray(records) ? records as readonly ToolExecutionRecord[] : [];
}

/** Target-specific instructions stay small; the Self boundary is repeated
 * here because this Reflector is invoked independently. */
/** Scope the Concern Reflector input; the snapshot is the only emotion source. */
export function concernReflectionModelInput(input: Pick<ReflectionInput, "memories" | "state" | "emotionEpisodes">): unknown {
  const context = reflectionConcernContext(input);
  return {
    memories: context.memories,
    concerns: context.concerns,
    concernContext: context.stats,
    ...(input.emotionEpisodes === undefined ? {} : { emotionEpisodes: input.emotionEpisodes })
  };
}

export function targetedReflectionSystemPrompt(target: ReflectionTarget): string {
  if (target === "self-change") return "あなたはReflectionのSelfChange担当です。最初に skill_read name=reflection-self-change を読み、その指示だけに従います。入力のstateChangesと現在のself / concerns、必要ならsubstrateから、今回のReflectionで何が変わり、何が残り、なぜ変わり、何が不明かを短くまとめる。recentSelfChangeがあれば、同じ説明を繰り返さず、継続した変化か新しい変化かを意識する。changed / reasonは200〜300文字以内、preserved / uncertaintyは200文字以内。現在のcharacter / values / communicationStyle / boundariesや自己紹介の言い換えを書かない。rawなbefore/after、ID、Event本文の複写を出力しない。変更がなければselfChangeを省略する。";
  const concernBoundary = target === "concern" ? "入力の唯一のactive Concernだけを扱う。新規Concernの作成・派生・分割はしない。concernChangeは省略（keep）、update（intent / reason）、deactivate（closeReason）のいずれか。focusとmotiveKindsは生成せず、詳細はreflection-concern skillに従う。emotionEpisodesは補助根拠として使い、単発の一時的な感情だけで終了しない。" : "";
  const personBasicBoundary = target === "person-basic" ? "入力のpersonBasicTarget.field, currentValue, lastConfirmedAtと固定Memoryから、そのfieldの実際の値を最大1claimだけ抽出する。currentValueがある場合は、新しいMemoryが現在値を確認するなら同じvalue、新しい値を確定するなら新しいvalueを返す。valueは対象fieldの値だけにし、ID、推測、手順を書かない。旅行・論文・予定・興味・価値観・境界は抽出しない。仮定・推測など値を確定できないMemoryや、値が矛盾して確定できない場合はclaimを省略する。現在値を維持する否定だけのMemoryでは、currentValueと同じvalueをclaimとして返す。" : "";
  const selfBoundary = target === "self" ? "入力のselfと確定Memoryだけを使う。Selfを出すのは反復経験・強い経験・既存Selfとの明確な矛盾がある場合だけ。感情状態は出力しない。" : "";
  return `あなたはReflection Sessionの${target} Reflectorです。最初に skill_read name=reflection-${target} を読み、その指示だけに従います。${concernBoundary}${personBasicBoundary}${selfBoundary}通常Action、ユーザーへの発話、Web検索、外部副作用は行いません。必要な根拠を読んだら探索を終え、必ず指定された構造化出力Toolを一度呼んで完了してください。保存・変更不要なときも対象schemaに有効な構造化出力を返します。`;
}

/**
 * Transitional target adapter: each maintenance pass commits only the delta for
 * its target.  It deliberately strips every other field before persistence.
 * The next slice replaces the shared prompt with target-specific prompts.
 */
export class OllamaTargetedReflectionModel implements TargetedReflectionModel {
  readonly #models: Readonly<Record<ReflectionTarget, TargetStructuredReflectionModel>>;
  constructor(config: OllamaChatConfig, logger: Logger = noopLogger, toolRegistry?: ToolRegistry) {
    const prompt = targetedReflectionSystemPrompt;
    const repairPrompt = (target: ReflectionTarget) => `あなたはReflection Sessionの${target} Reflectorのrepair担当です。読み取りToolは利用できません。渡された固定入力、schema、validation issueだけを根拠にし、永続ID・局所参照・根拠IDを出力せず、必ず指定された構造化出力Toolを一度呼んで完了してください。本文、Markdown、通常Action、ユーザーへの発話、外部副作用は返しません。保存・変更不要なときも対象schemaに有効な構造化出力を返します。`;
    const schemas: Record<ReflectionTarget, z.ZodType> = { memory: MemoryReflectorOutputSchema, reconciliation: MemoryReconciliationOutputSchema, concern: ConcernReflectorOutputSchema, relationship: RelationshipReflectorOutputSchema, "person-basic": PersonBasicReflectorOutputSchema, "self": SelfReflectorOutputSchema, "self-change": SelfChangeReflectorOutputSchema };
    this.#models = Object.fromEntries((["memory", "reconciliation", "person-basic", "concern", "relationship", "self", "self-change"] as const).map((target) => [target, new TargetStructuredReflectionModel(
      createOllamaReflectionInvoker(config, logger, prompt(target), toolRegistry, schemas[target], true, target),
      createOllamaReflectionInvoker(config, logger, repairPrompt(target), undefined, schemas[target], false, target),
      schemas[target], prompt(target), logger
    )])) as Record<ReflectionTarget, TargetStructuredReflectionModel>;
  }
  async reflect(target: ReflectionTarget, input: ReflectionInput, signal: AbortSignal): Promise<ReflectorResult> {
    const memories = input.memories.map(({ kind, summary, occurredAt }) => ({ kind, summary, occurredAt }));
    const relationship = target === "relationship" ? relationshipReflectionContext(input) : undefined;
    const scoped = target === "memory"
      ? { events: input.events.map(({ occurredAt, summary }) => ({ occurredAt, summary })) }
      : target === "reconciliation"
        ? { anchor: memories[0] }
        : target === "concern"
        ? concernReflectionModelInput(input)
        : target === "relationship"
          ? { events: (relationship?.events ?? []).slice(-32).map(({ occurredAt, summary }) => ({ occurredAt, summary })), memories: (relationship?.memories ?? []).map(({ kind, summary, occurredAt }) => ({ kind, summary, occurredAt })), ...(input.relationshipTargets?.[0] === undefined ? {} : { relationshipTarget: { aspects: input.relationshipTargets[0].aspects } }) }
          : target === "person-basic"
            ? { ...(input.personBasicTarget === undefined ? {} : { target: input.personBasicTarget }), memories }
            : target === "self-change"
              ? { self: input.self, memories, stateChanges: (input.stateChanges ?? []).map(({ target, operation }) => ({ target, operation })), concerns: input.state.concerns.map(({ focus, motiveKinds, status }) => ({ focus, motiveKinds, status })), ...(input.recentSelfChange === undefined ? {} : { recentSelfChange: input.recentSelfChange }), ...(input.substrate === undefined ? {} : { substrate: input.substrate }) }
              : { self: input.self, memories };
    // Tool call counters restart for each Reflector.  Scope the tool-run key by
    // target and, for each Memory formation batch, by its stable first Event.
    // Otherwise `tool-1` in two different batches would reuse the same
    // idempotency key with different inputs.
    return this.#models[target].reflect(scoped, signal, input.agentId, reflectionToolRunScope(target, input));
  }
}

/**
 * Returns the idempotency namespace shared by all read tools in one Reflector
 * invocation.  A Memory target runs once per Event batch, whereas the other
 * targets run only once per Reflection Session.
 */
export function reflectionToolRunScope(target: ReflectionTarget, input: Pick<ReflectionInput, "reflectionId" | "events" | "memories">): string {
  if (target === "reconciliation") {
    const anchor = input.memories[0]?.id;
    return `${input.reflectionId}:${target}:${anchor ?? "unbound"}`;
  }
  if (target !== "memory") return `${input.reflectionId}:${target}`;
  const batchAnchorEventId = input.events[0]?.id;
  return batchAnchorEventId === undefined
    ? `${input.reflectionId}:${target}:empty`
    : `${input.reflectionId}:${target}:${batchAnchorEventId}`;
}
