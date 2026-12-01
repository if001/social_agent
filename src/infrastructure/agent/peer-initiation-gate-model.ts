import type { CultureModelView } from "../../application/culture-view.js";
import type { PeerInitiationModel } from "../../application/peer-initiation-gate.js";
import { PeerInitiationDecisionSchema, type PeerInitiationDecision } from "../../application/peer-initiation-gate.js";
import type { AgentCoreInput } from "../../domain/contracts.js";
import { errorLogContext, noopLogger, type Logger } from "../../observability/logger.js";
import { providerFailure, type OllamaChatConfig } from "./ollama-provider.js";
import { normalizeModelOutput } from "./model-output-normalizer.js";
import { createOllamaFunctionCallingModel } from "./ollama-structured-output.js";

export const peerInitiationGateSystemPrompt = `あなたはAgentの軽量 Peer Initiation Gateです。idle以外の自律Eventで今allowlist peerへ会話を始める具体的な自分の動機があるかだけを判定する。好奇心、反論、遊び、共有、協力、苛立ち、退屈、相手への興味は動機になれる。入力にcultureがある場合、文化テーマを一緒に試すことも動機になれる。ただし礼儀、返答待ち、相手に役立つはずという推測だけでは始めない。退屈しのぎは、具体的に試したい遊び・問い・競争の対象がある場合だけ動機になる。initiateではallowlistの自然言語表示名と短い理由だけを返す。本文、Conversation Goal、配送先、IDを作らない。指定されたfunction toolを一度呼び出す。`;
export function peerInitiationGatePayload(input: AgentCoreInput, peers: readonly { readonly displayName: string }[], culture?: CultureModelView) {
  return {
    event: input.observation.summary.slice(0, 800),
    self: { disposition: input.currentSelf.disposition.slice(0, 320), story: input.currentSelf.selfStory.slice(0, 320) },
    mood: input.state.mood,
    concerns: input.state.concerns.slice(0, 3).map(({ focus }) => focus.slice(0, 240)),
    relationships: input.state.relationships.slice(0, 6).map(({ description }) => description.slice(0, 400)),
    memories: input.memories.slice(0, 3).map(({ content }) => content.slice(0, 320)),
    recentExperiences: input.recentExperiences.slice(-3).map(({ observation }) => observation.summary.slice(0, 240)),
    peers,
    ...(culture === undefined ? {} : { culture })
  };
}

export function createOllamaPeerInitiationGateModel(config: OllamaChatConfig, logger: Logger = noopLogger, culture?: CultureModelView): PeerInitiationModel {
  const model = createOllamaFunctionCallingModel(PeerInitiationDecisionSchema, "decide_peer_initiation", config);
  return { async decide(input: AgentCoreInput, peers, signal): Promise<PeerInitiationDecision> {
    const payload = JSON.stringify(peerInitiationGatePayload(input, peers, culture));
    const startedAt = Date.now();
    try {
      const result = await model.invoke([{ role: "system", content: peerInitiationGateSystemPrompt }, { role: "user", content: payload }], { signal });
      const normalized = normalizeModelOutput(PeerInitiationDecisionSchema, result);
      if (normalized.discardedFieldPaths.length > 0) logger.log("info", "peer_initiation_gate.unknown_fields_discarded", { fieldCount: normalized.discardedFieldPaths.length, fields: JSON.stringify(normalized.discardedFieldPaths) });
      const decision = PeerInitiationDecisionSchema.parse(normalized.value);
      logger.log("info", "peer_initiation_gate.model_completed", { elapsedMs: Date.now() - startedAt, inputChars: payload.length, outputChars: JSON.stringify(result).length, decision: decision.decision });
      return decision;
    } catch (error) { const failure = providerFailure("Peer Initiation Gate", error, signal); logger.log("warn", "peer_initiation_gate.failed", { ...errorLogContext(failure) }); throw failure; }
  } };
}
