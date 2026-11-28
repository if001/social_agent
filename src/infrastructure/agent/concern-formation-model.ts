import type { ConcernFormationInput, ConcernFormationModel } from "../../application/concern-formation.js";
import { ConcernFormationCandidateSchema } from "../../application/concern-formation.js";
import { errorLogContext, noopLogger, type Logger } from "../../observability/logger.js";
import { modelJsonSchema } from "./model-json-schema.js";
import { createOllamaChatModel, providerFailure, type OllamaChatConfig } from "./ollama-provider.js";
import { parseModelJson } from "./model-json-parser.js";
import { toModelRecordView } from "./model-record-view.js";

export const concernFormationSystemPrompt = "現在のAgentが次の複数Eventにわたり自分から扱いたい、一つだけのConcernをJSON objectで返す。許可fieldはfocusとmotiveKindsだけ。focusは関心対象、motiveKindsは関心の向きである。出来事の経緯、根拠、会話ログ、実行手順、日時、相手への配慮、ID、status、理由、計画は書かない。現在の関心が終わった後に、自分のSelf、Mood、今回の経験、Memoryから自然に残る対象を選ぶ。";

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

export function createOllamaConcernFormationModel(config: OllamaChatConfig, logger: Logger = noopLogger): ConcernFormationModel {
  const model = createOllamaChatModel({ ...config, think: "low" }).withConfig({ format: modelJsonSchema(ConcernFormationCandidateSchema) });
  return {
    async form(input, signal) {
      const view = concernFormationModelInput(input);
      const startedAt = Date.now();
      try {
        const result = await model.invoke([{ role: "system", content: concernFormationSystemPrompt }, { role: "user", content: JSON.stringify(view) }], { signal });
        const content = textOf(result.content);
        if (content.trim() === "") throw new Error("Concern formation returned empty content");
        const parsed = ConcernFormationCandidateSchema.parse(parseModelJson(content));
        logger.log("info", "concern_formation.model_completed", { agentId: input.agentId, elapsedMs: Date.now() - startedAt, inputChars: JSON.stringify(view).length, outputChars: content.length });
        return parsed;
      } catch (error) {
        const failure = providerFailure("Concern formation", error, signal);
        logger.log("warn", "concern_formation.failed", { agentId: input.agentId, ...errorLogContext(failure) });
        throw failure;
      }
    }
  };
}
