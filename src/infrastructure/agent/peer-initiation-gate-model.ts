import type { PeerInitiationModel } from "../../application/peer-initiation-gate.js";
import { PeerInitiationDecisionSchema, type PeerInitiationDecision } from "../../application/peer-initiation-gate.js";
import type { AgentCoreInput } from "../../domain/contracts.js";
import { errorLogContext, noopLogger, type Logger } from "../../observability/logger.js";
import { providerFailure, type OllamaChatConfig } from "./ollama-provider.js";
import { normalizeModelOutput } from "./model-output-normalizer.js";
import { describePersonModel } from "../../application/other-person-model.js";
import { createOllamaFunctionCallingModel } from "./ollama-structured-output.js";

export const peerInitiationGateSystemPrompt = `あなたはAgentの軽量 Peer Initiation Gateです。idle以外の自律Eventで今allowlist peerへ会話を始める具体的な自分の動機があるかだけを判定する。好奇心、反論、遊び、共有、協力、苛立ち、退屈、相手への興味は動機になれる。ただし礼儀、返答待ち、相手に役立つはずという推測だけでは始めない。退屈しのぎは、具体的に試したい遊び・問い・競争の対象がある場合だけ動機になる。initiateではallowlistの自然言語表示名と短い理由だけを返す。本文、会話の目的、配送先、IDを作らない。指定されたfunction toolを一度呼び出す。`;
export function peerInitiationGatePayload(input: AgentCoreInput, peers: readonly { readonly displayName: string }[], recentSummaries: readonly { readonly summary: string }[]) {
  return {
    event: input.observation.summary.slice(0, 800),
    self: { character: (input.currentSelf.character ?? "").slice(0, 320), values: (input.currentSelf.values ?? "").slice(0, 320), communicationStyle: (input.currentSelf.communicationStyle ?? "").slice(0, 240), boundaries: (input.currentSelf.boundaries ?? "").slice(0, 240) },
    emotions: input.emotionEpisodes.filter(({ status }) => status === "active" || status === "residual").slice(0, 8).map((episode) => `${episode.emotion}:${episode.status}:${episode.intensity}${episode.status === "residual" ? "" : `:${episode.targetLabel}`}`),
    concerns: input.state.concerns.slice(0, 3).map(({ focus }) => focus.slice(0, 240)),
    otherPersonModels: input.otherPersonModels.slice(0, 6).map((model) => describePersonModel(model).slice(0, 400)),
    memories: input.memories.slice(0, 3).map(({ content }) => content.slice(0, 320)),
    recentSummaries: recentSummaries.map(({ summary }) => summary.slice(0, 240)),
    peers,
  };
}

export function createOllamaPeerInitiationGateModel(config: OllamaChatConfig, logger: Logger = noopLogger): PeerInitiationModel {
  const model = createOllamaFunctionCallingModel(PeerInitiationDecisionSchema, "decide_peer_initiation", config);
  return { async decide(input: AgentCoreInput, peers, recentSummaries, signal): Promise<PeerInitiationDecision> {
    const payload = JSON.stringify(peerInitiationGatePayload(input, peers, recentSummaries));
    const startedAt = Date.now();
    try {
      const result = await model.invoke([{ role: "system", content: peerInitiationGateSystemPrompt }, { role: "user", content: payload }], { signal });
      const normalized = normalizeModelOutput(PeerInitiationDecisionSchema, result);
      if (normalized.discardedFieldPaths.length > 0) logger.log("info", "peer_initiation_gate.unknown_fields_discarded", { fieldCount: normalized.discardedFieldPaths.length, fields: JSON.stringify(normalized.discardedFieldPaths) });
      const decision = PeerInitiationDecisionSchema.parse(normalized.value);
      logger.log("info", "peer_initiation_gate.model_completed", { elapsedMs: Date.now() - startedAt, inputChars: payload.length, outputChars: JSON.stringify(result ?? null).length, decision: decision.decision });
      return decision;
    } catch (error) { const failure = providerFailure("Peer Initiation Gate", error, signal); logger.log("warn", "peer_initiation_gate.failed", { ...errorLogContext(failure) }); throw failure; }
  } };
}
