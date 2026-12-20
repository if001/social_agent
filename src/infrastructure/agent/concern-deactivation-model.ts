import type { ConcernReviewDecision, ConcernReviewInput, ConcernReviewer } from "../../application/concern-deactivation.js";
import { ConcernReviewDecisionSchema } from "../../application/concern-deactivation.js";
import { errorLogContext, noopLogger, type Logger } from "../../observability/logger.js";
import { normalizeModelOutput } from "./model-output-normalizer.js";
import { toEmotionEpisodeView } from "../../domain/emotion.js";
import { toModelRecordView } from "./model-record-view.js";
import { createOllamaFunctionCallingModel } from "./ollama-structured-output.js";
import { providerFailure, type OllamaChatConfig } from "./ollama-provider.js";

export const concernDeactivationSystemPrompt = `あなたは現在のAgentの唯一のactive Concernを続けるか閉じるかを判定するReviewerです。指定されたfunction toolで一度だけ返してください。

入力:
- concern.focus: 長期的に関心を向ける対象。
- concern.motiveKinds: focusへ向ける関心の方向。
- keepReviewCount: このactive ConcernがこれまでConcern Reviewでkeepされた回数。
- observation / experience / currentDesire / createdMemories: 今回のEventと経験。
- emotionEpisodes: 現在のactive / residualの感情Episode。対象・状態・強度・原因を見る。

判断手順:
1. concern.focusとmotiveKindsを読み、今回のobservation・experience・currentDesireがその関心を進めたか、満たしたか、置き換えたかを確認する。
2. keepReviewCountを確認する。0〜4回は、今回の経験にclose根拠がなければkeepを基本とする。ただし、boredは同じplay・Concernの反復が続く、又は入力から関心の薄れが読み取れる場合、keepReviewCountが少なくてもcloseできる。5回以上は、現在も続ける具体的な根拠がない限りcloseを強く検討する。
3. closeする場合はcloseReasonを一つ選ぶ。keepする場合は理由を短く書く。

closeReason:
- satisfied: 関心の目的・問い・確認が満たされ、現在のConcernがもう行動を動かさない。observation/experience/currentDesire/createdMemoriesに解決の根拠がある。ユーザーが明示的に「問題ない」「もう大丈夫」と確認し、残る具体的な次行為がない場合はsatisfiedを優先する。
- abandoned: 価値・進展可能性・関係の前提を実際に失った。単なる不快感や一度の失敗では選ばない。
- superseded: 別の関心・目標・関係が現在の関心を置き換えた。置き換えの根拠をobservation/experience/currentDesireに確認する。
- stagnant: keepReviewCountが5回以上で、今回も具体的な進展・次行為・新しい問いがない。
- bored: 同じplay・Concern・検索の反復が続く、又は入力から関心の薄れが読み取れる。keepReviewCountが5回以上でなくても、外部の事実根拠がなくても選べる。
- stale: 長期間の未更新を今回の入力だけから判断できないため、このReviewerでは選ばない。

keep:
- currentDesireやobservationに、現在も残っている具体的な次行為・問い・確認がある。ただしboredの根拠がある場合は、次行為が残っていてもboredを優先できる。
- 未解決だが、今回のobservation/experience/currentDesireに進展または新しい問いがある。
- keepReviewCountが0〜4回で、close根拠がない。

制約:
- 一度の一時的な感情だけではcloseしない。1回で終了するConcernはsatisfied / abandoned / superseded、又は続くboredom・反復によるboredで判断する。
- closeReasonは一つのみ。ID、status操作、次の手順、Tool名をreasonへ書かない。
- reasonはconcern.focusと、どの入力根拠が判断を支えたかを短く説明する。
- 入力にない事実・理由を作らない。`;



const repairPrompt = `${concernDeactivationSystemPrompt} 直前の出力はschema検証に失敗した。新しい意味判断をせず、固定inputと直前出力だけを使い、同じschemaに適合するdecision、reason、必要ならcloseReasonを返す。`;

export function concernReviewModelInput(input: ConcernReviewInput): unknown {
  return toModelRecordView({
    concern: { focus: input.concern.focus, motiveKinds: input.concern.motiveKinds },
    signals: input.signals,
    ...(input.observation === undefined ? {} : { observation: input.observation }),
    ...(input.experience === undefined ? {} : { experience: input.experience }),
    ...(input.currentDesire === undefined ? {} : { currentDesire: input.currentDesire }),
    ...(input.createdMemories === undefined ? {} : { createdMemories: input.createdMemories }),
    ...(input.emotionEpisodes === undefined ? {} : { emotionEpisodes: input.emotionEpisodes.filter(({ status }) => status === "active" || status === "residual").slice(0, 12).map(toEmotionEpisodeView) })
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
