import { AgentDesireSchema, type AgentDesire, type AgentCoreInput } from "../../domain/contracts.js";
import { desireIntentPolicy, type DesireSelector, type DesireSelection } from "../../application/desire-selector.js";
import { errorLogContext, noopLogger, type Logger } from "../../observability/logger.js";
import { normalizeModelOutput } from "./model-output-normalizer.js";
import { createOllamaFunctionCallingModel } from "./ollama-structured-output.js";
import { providerFailure, type OllamaChatConfig } from "./ollama-provider.js";

export const desireSelectorSystemPrompt = `あなたはAgentの今回のDesireを決める軽量なSelectorです。
入力のEvent、現在Concern、直前の会話、自己、Relationship、Moodから、今回のfocusとintentionだけを返してください。
intentionは以下の英語値のみです。
- understand: 既知を整理・説明する
- verify: 特定の主張・仮説・記憶を根拠で確かめる
- explore: 未知の対象を一つ広げる
- express: 自分の発見・感情・考えを共有する
- challenge: 誤り・違和感を根拠付きで伝える
- connect: 既知のRelationshipを踏まえ関係を進める
- protect: 守る対象を決め、断る・伏せる・確認する・代替を出す
- play: 対象・ルール・相手を持つ遊びを行う
- rest: 深追いせず休む・関与しない・先延ばしする
intentionはDesireの向きであり、ActionやToolではありません。
currentConcernがある場合は、それを今回の主な向きとして扱い、無視して別の長期的関心を作らないでください。
Conversation Goalとhistoriesがある場合も、現在のEventとの関係を確認してください。
入力にない事実を作らず、focusは今回働きかけたい具体的な対象にしてください。`;

export function createOllamaDesireSelector(config: OllamaChatConfig, logger: Logger = noopLogger): DesireSelector {
  const model = createOllamaFunctionCallingModel(AgentDesireSchema, "select_desire", config);
  return {
    async select(input: AgentCoreInput, signal: AbortSignal): Promise<DesireSelection> {
      const payload = {
        event: { kind: input.observation.kind, summary: input.observation.summary, facts: input.observation.facts, content: input.observation.content },
        currentConcern: input.state.concerns[0] === undefined ? undefined : { focus: input.state.concerns[0].focus, motiveKinds: input.state.concerns[0].motiveKinds },
        histories: input.histories ?? [],
        conversation: input.conversation === undefined ? undefined : { goal: input.conversation.goal, mode: input.conversation.mode, status: input.conversation.status },
        self: { identity: input.currentSelf.identity, disposition: input.currentSelf.disposition, selfStory: input.currentSelf.selfStory },
        commitments: input.currentSelf.commitments.slice(0, 8).map((commitment) => commitment.slice(0, 400)),
        relationships: input.state.relationships.slice(0, 6).map(({ description }) => ({ description })),
        mood: input.state.mood
      };
      try {
        const result = await model.invoke([{ role: "system", content: desireSelectorSystemPrompt }, { role: "user", content: JSON.stringify(payload) }], { signal });
        const desire = AgentDesireSchema.parse(normalizeModelOutput(AgentDesireSchema, result).value);
        return { desire, policy: desireIntentPolicy(desire.intention) };
      } catch (error) {
        const failure = providerFailure("Desire Selector", error, signal);
        logger.log("warn", "desire_selector.failed", { ...errorLogContext(failure) });
        throw failure;
      }
    }
  };
}
