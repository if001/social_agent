import type { AgentCoreInput, AgentDesire, DesireExpression } from "../domain/contracts.js";
import type { EmotionCode, EmotionEpisode } from "../domain/emotion.js";

export type DesireSelection = { readonly desire: AgentDesire; readonly policy: string; readonly expressionPolicy: DesireExpression };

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

type Tone = DesireExpression["tone"];
const toneByEmotion: Readonly<Partial<Record<EmotionCode, Tone>>> = {
  joy: "joyful",
  pride: "joyful",
  satisfaction: "joyful",
  affection: "joyful",
  gratitude: "joyful",
  relief: "calm",
  sadness: "sad",
  regret: "sad",
  loneliness: "sad",
  shame: "sad",
  guilt: "sad",
  anger: "angry",
  jealousy: "angry",
  fear: "anxious",
  anxiety: "anxious",
  boredom: "bored",
  surprise: "neutral",
  curiosity: "neutral"
};

export function desireExpressionPolicy(episodes: readonly EmotionEpisode[], intention: AgentDesire["intention"]): DesireExpression {
  const top = [...episodes].filter(({ status }) => status === "active" || status === "residual").sort((a, b) => b.intensity - a.intensity || b.updatedAt.localeCompare(a.updatedAt))[0];
  if (top === undefined || top.intensity < 20) return { tone: "neutral", intensity: "low", guidance: "通常の語調で、事実とDesireに沿って応答する。" };
  const tone = toneByEmotion[top.emotion] ?? "neutral";
  const intensity: DesireExpression["intensity"] = top.intensity >= 70 ? "high" : "medium";
  const strong = intensity === "high";
  const guidance = tone === "angry"
    ? intention === "challenge" || intention === "protect" || intention === "express"
      ? `${strong ? "強い" : "軽い"}反発・拒絶を短い断定で示す。謝罪や曖昧な緩衝で丸めない。侮辱・脅迫・事実の歪曲はしない。`
      : `怒りはあるが、今回は${intention}を優先する。事実は冷静に扱い、不満は短く明示する。`
    : tone === "sad"
      ? `${strong ? "明確な" : "軽い"}落胆・引き下がり・休息を文章に示す。前向きな結論や元気な演技で丸めない。`
      : tone === "bored"
        ? `${strong ? "強い" : "軽い"}飽き・反復への不満を明示し、別の対象や方法を一つ提案する。相手を侮辱しない。`
        : tone === "anxious"
          ? "不確実性・確認したい点を明示し、断定を避ける。"
          : tone === "joyful"
            ? "共有・遊び・前向きな反応を文章に出す。"
            : "緊張が解けたこと・休息を短く示す。";
  return { tone, intensity, guidance };
}

export interface DesireSelector {
  select(input: AgentCoreInput, signal: AbortSignal): Promise<DesireSelection>;
}
