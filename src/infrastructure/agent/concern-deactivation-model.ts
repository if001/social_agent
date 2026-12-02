import type { ConcernReviewDecision, ConcernReviewInput, ConcernReviewer } from "../../application/concern-deactivation.js";
import { ConcernReviewDecisionSchema } from "../../application/concern-deactivation.js";
import { errorLogContext, noopLogger, type Logger } from "../../observability/logger.js";
import { normalizeModelOutput } from "./model-output-normalizer.js";
import { toModelRecordView } from "./model-record-view.js";
import { createOllamaFunctionCallingModel } from "./ollama-structured-output.js";
import { providerFailure, type OllamaChatConfig } from "./ollama-provider.js";

export const concernDeactivationSystemPrompt = "現在のAgentの唯一のConcernを続けるか閉じるかを、指定されたfunction toolで返す。decisionはkeep又はclose。closeのときはcloseReasonをsatisfied、abandoned、superseded、stagnant、bored、staleから一つ選ぶ。今回のobservation・experience・currentDesire・createdMemoriesと、activeForDays、lastProgressAt、progressCount、focusCountSinceProgress、boredom・frustration・restlessnessの反復、avoid・rest・playの反復、同じ方法の失敗、新しいMemoryの不在、Commitmentを意味として読む。frustrationはanger、restlessnessはanxietyの代理指標である。今回の会話で疑問が解決し、現在のConcernがもう自分を動かさないならclose。長く続き、進展がなく、退屈・回避・反復があるならclose。進展がある、Commitmentに紐づく、明確な次の一手があるならkeep。単発の一時的なFeelingだけではcloseしない。reasonは現在のConcernと根拠の関係を短く説明し、ID、status操作、次の手順を書かない。";

const repairPrompt = `${concernDeactivationSystemPrompt} 直前の出力はschema検証に失敗した。新しい意味判断をせず、固定inputと直前出力だけを使い、同じschemaに適合するdecision、reason、必要ならcloseReasonを返す。`;

export function concernReviewModelInput(input: ConcernReviewInput): unknown {
  return toModelRecordView({
    concern: { focus: input.concern.focus, motiveKinds: input.concern.motiveKinds },
    signals: input.signals,
    ...(input.observation === undefined ? {} : { observation: input.observation }),
    ...(input.experience === undefined ? {} : { experience: input.experience }),
    ...(input.currentDesire === undefined ? {} : { currentDesire: input.currentDesire }),
    ...(input.createdMemories === undefined ? {} : { createdMemories: input.createdMemories })
  });
}

type ConcernReviewInvoke = (systemPrompt: string, payload: unknown, signal: AbortSignal) => Promise<unknown>;

export async function reviewConcernWithRepair(invoke: ConcernReviewInvoke, input: ConcernReviewInput, signal: AbortSignal, logger: Logger = noopLogger): Promise<ConcernReviewDecision> {
  const view = concernReviewModelInput(input);
  let repair: { readonly invalidOutput: unknown; readonly validationIssues: readonly { readonly path: readonly PropertyKey[]; readonly message: string }[] } | undefined;
  for (let attempt = 1; attempt <= 2; attempt += 1) {
    const raw = await invoke(repair === undefined ? concernDeactivationSystemPrompt : repairPrompt, repair === undefined ? view : { input: view, ...repair }, signal);
    let issues: readonly { readonly path: readonly PropertyKey[]; readonly message: string }[];
    try {
      const normalized = normalizeModelOutput(ConcernReviewDecisionSchema, raw);
      if (normalized.discardedFieldPaths.length > 0) logger.log("info", "concern_deactivation.unknown_fields_discarded", { agentId: input.agentId, attempt, fieldCount: normalized.discardedFieldPaths.length });
      const parsed = ConcernReviewDecisionSchema.safeParse(normalized.value);
      if (parsed.success) return parsed.data;
      issues = parsed.error.issues.map(({ path, message }) => ({ path, message }));
    } catch (error) {
      issues = [{ path: [], message: error instanceof Error ? error.message : "Concern review output is invalid" }];
    }
    if (attempt === 2) throw new Error(`Concern review output failed schema validation: ${issues.map(({ message }) => message).join("; ")}`);
    repair = { invalidOutput: raw, validationIssues: issues };
  }
  throw new Error("Concern review repair did not complete");
}

export function createOllamaConcernReviewer(config: OllamaChatConfig, logger: Logger = noopLogger): ConcernReviewer {
  const model = createOllamaFunctionCallingModel(ConcernReviewDecisionSchema, "review_concern", config);
  return {
    async review(input, signal) {
      try {
        return await reviewConcernWithRepair(
          (systemPrompt, payload, requestSignal) => model.invoke([{ role: "system", content: systemPrompt }, { role: "user", content: JSON.stringify(payload) }], { signal: requestSignal }),
          input,
          signal,
          logger
        );
      } catch (error) {
        const failure = providerFailure("Concern review", error, signal);
        logger.log("warn", "concern_deactivation.failed", { agentId: input.agentId, ...errorLogContext(failure) });
        throw failure;
      }
    }
  };
}
