import type { ConcernFormationCandidate, ConcernFormationInput, ConcernFormationModel } from "../../application/concern-formation.js";
import { ConcernFormationCandidateSchema } from "../../application/concern-formation.js";
import { errorLogContext, noopLogger, type Logger } from "../../observability/logger.js";
import { modelOutputJsonSchema } from "./model-json-schema.js";
import { createOllamaChatModel, providerFailure, type OllamaChatConfig } from "./ollama-provider.js";
import { parseModelJson } from "./model-json-parser.js";
import { normalizeModelOutput } from "./model-output-normalizer.js";
import { toModelRecordView } from "./model-record-view.js";

export const concernFormationSystemPrompt = "現在のAgentが次の複数Eventにわたり自分から扱いたい、一つだけのConcernをJSON objectで返す。許可fieldはfocusとmotiveKindsだけ。focusは関心対象、motiveKindsは関心の向きである。出来事の経緯、根拠、会話ログ、実行手順、日時、相手への配慮、ID、status、理由、計画は書かない。現在の関心が終わった後に、自分のSelf、Mood、今回の経験、Memoryから自然に残る対象を選ぶ。";
const concernFormationRepairPrompt = `${concernFormationSystemPrompt} 直前の出力はschema検証に失敗した。新しい意味判断をせず、固定inputと直前出力だけを使い、同じschemaに適合するfocusとmotiveKindsを返す。`;

function textOf(value: unknown): string {
  if (typeof value === "string") return value;
  if (!Array.isArray(value)) return "";
  return value.map((part) => typeof part === "object" && part !== null && "text" in part && typeof (part as { text?: unknown }).text === "string" ? (part as { text: string }).text : "").join("");
}

export function concernFormationModelInput(input: ConcernFormationInput): unknown {
  return toModelRecordView({
    self: input.self,
    mood: input.mood,
    ...(input.experience === undefined ? {} : { experience: input.experience }),
    memories: input.memories.slice(0, 4),
    ...(input.previousConcern === undefined ? {} : { previousConcern: input.previousConcern })
  });
}

type ConcernFormationInvoke = (systemPrompt: string, payload: unknown, signal: AbortSignal) => Promise<unknown>;

export async function formConcernWithRepair(
  invoke: ConcernFormationInvoke,
  input: ConcernFormationInput,
  signal: AbortSignal,
  logger: Logger = noopLogger
): Promise<ConcernFormationCandidate> {
  const view = concernFormationModelInput(input);
  const startedAt = Date.now();
  let repair: { readonly invalidOutput: unknown; readonly validationIssues: readonly { readonly path: readonly PropertyKey[]; readonly message: string }[] } | undefined;
  for (let attempt = 1; attempt <= 2; attempt += 1) {
    const payload = repair === undefined ? view : { input: view, ...repair };
    const content = textOf(await invoke(repair === undefined ? concernFormationSystemPrompt : concernFormationRepairPrompt, payload, signal));
    if (content.trim() === "") throw new Error("Concern formation returned empty content");
    let raw: unknown;
    let issues: readonly { readonly path: readonly PropertyKey[]; readonly message: string }[];
    try {
      raw = parseModelJson(content);
      const normalized = normalizeModelOutput(ConcernFormationCandidateSchema, raw);
      if (normalized.discardedFieldPaths.length > 0) logger.log("info", "concern_formation.unknown_fields_discarded", { agentId: input.agentId, attempt, fieldCount: normalized.discardedFieldPaths.length, fields: JSON.stringify(normalized.discardedFieldPaths) });
      const parsed = ConcernFormationCandidateSchema.safeParse(normalized.value);
      if (parsed.success) {
        logger.log("info", "concern_formation.model_completed", { agentId: input.agentId, attempt, elapsedMs: Date.now() - startedAt, inputChars: JSON.stringify(view).length, outputChars: content.length });
        return parsed.data;
      }
      issues = parsed.error.issues.map(({ path, message }) => ({ path, message }));
    } catch (error) {
      raw = content;
      issues = [{ path: [], message: error instanceof Error ? error.message : "Concern formation output is not JSON" }];
    }
    const record = typeof raw === "object" && raw !== null && !Array.isArray(raw) ? raw as Record<string, unknown> : undefined;
    logger.log("warn", "concern_formation.output_invalid", { agentId: input.agentId, attempt, issueCount: issues.length, ...(record === undefined ? {} : { returnedKeys: Object.keys(record).join(",").slice(0, 200) }) });
    if (attempt === 2) throw new Error(`Concern formation output failed schema validation: ${issues.map(({ message }) => message).join("; ")}`);
    repair = { invalidOutput: raw, validationIssues: issues };
  }
  throw new Error("Concern formation repair did not complete");
}

export function createOllamaConcernFormationModel(config: OllamaChatConfig, logger: Logger = noopLogger): ConcernFormationModel {
  const model = createOllamaChatModel({ ...config, think: "low" }).withConfig({ format: modelOutputJsonSchema(ConcernFormationCandidateSchema) });
  return {
    async form(input, signal) {
      try {
        return await formConcernWithRepair(
          async (systemPrompt, payload, requestSignal) => (await model.invoke([{ role: "system", content: systemPrompt }, { role: "user", content: JSON.stringify(payload) }], { signal: requestSignal })).content,
          input,
          signal,
          logger
        );
      } catch (error) {
        const failure = providerFailure("Concern formation", error, signal);
        logger.log("warn", "concern_formation.failed", { agentId: input.agentId, ...errorLogContext(failure) });
        throw failure;
      }
    }
  };
}
