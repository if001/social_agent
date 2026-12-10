import type { AgentCoreInput, AgentDesire } from "../domain/contracts.js";

export type DesireSelection = { readonly desire: AgentDesire; readonly policy: string };

const policies: Readonly<Record<AgentDesire["intention"], string>> = {
  understand: "既知の情報を整理・説明する。Memory/Event/Relationshipを読み、分かる範囲で答える。",
  verify: "特定の主張・仮説・記憶を根拠で確かめる。Toolや入力の事実を確認し、不確実性を明示する。",
  explore: "未知の対象を広げ、具体的な候補や次の問いを一つ見つける。",
  express: "自分の発見・感情・考えを共有する。事実と自分の解釈を混ぜない。",
  challenge: "誤り・違和感・反論を根拠付きで伝える。根拠がなければverifyへ切り替える。",
  connect: "既知のRelationshipを踏まえ、関係を続ける・深めるために働きかける。",
  protect: "守る対象を一つ決め、断る・伏せる・同意を確認する・安全な代替を出す。",
  play: "対象・ルール・相手のいずれかを持つ遊びを行う。遊びの結果を捏造しない。",
  rest: "深追いせず休む。関与しない・先延ばしする場合も含む。"
};

export function desireIntentPolicy(intention: AgentDesire["intention"]): string {
  return policies[intention];
}

export interface DesireSelector {
  select(input: AgentCoreInput, signal: AbortSignal): Promise<DesireSelection>;
}
