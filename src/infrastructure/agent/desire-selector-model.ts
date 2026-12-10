import { AgentDesireSchema, type AgentDesire, type AgentCoreInput } from "../../domain/contracts.js";
import type { DesireSelector } from "../../application/desire-selector.js";
import { errorLogContext, noopLogger, type Logger } from "../../observability/logger.js";
import { normalizeModelOutput } from "./model-output-normalizer.js";
import { createOllamaFunctionCallingModel } from "./ollama-structured-output.js";
import { providerFailure, type OllamaChatConfig } from "./ollama-provider.js";

export const desireSelectorSystemPrompt = `あなたはAgentの今回のDesireを決める軽量なSelectorです。
入力のEvent、現在Concern、直前の会話、自己、Relationship、Moodから、今回のfocusとintentionだけを返してください。
intentionは understand / verify / explore / express / challenge / connect / protect / play / rest の英語値のみです。
intentionはDesireの向きであり、ActionやToolではありません。
currentConcernを無視して別の長期的関心を作らないでください。入力にない事実を作らず、focusは今回働きかけたい具体的な対象にしてください。
desire-intention skillの方針に従い、選んだintentionで使うToolと最終Actionの方向を意識してください。`;

export function createOllamaDesireSelector(config: OllamaChatConfig, logger: Logger = noopLogger): DesireSelector {
  const model = createOllamaFunctionCallingModel(AgentDesireSchema, "select_desire", config);
  return {
    async select(input: AgentCoreInput, signal: AbortSignal): Promise<AgentDesire> {
      const payload = {
        event: input.observation,
        currentConcern: input.state.concerns[0] === undefined ? undefined : { focus: input.state.concerns[0].focus, motiveKinds: input.state.concerns[0].motiveKinds },
        histories: input.histories ?? [],
        conversation: input.conversation,
        self: { identity: input.currentSelf.identity, disposition: input.currentSelf.disposition, selfStory: input.currentSelf.selfStory },
        relationships: input.state.relationships.slice(0, 6),
        mood: input.state.mood
      };
      try {
        const result = await model.invoke([{ role: "system", content: desireSelectorSystemPrompt }, { role: "user", content: JSON.stringify(payload) }], { signal });
        return AgentDesireSchema.parse(normalizeModelOutput(AgentDesireSchema, result).value);
      } catch (error) {
        const failure = providerFailure("Desire Selector", error, signal);
        logger.log("warn", "desire_selector.failed", { ...errorLogContext(failure) });
        throw failure;
      }
    }
  };
}
