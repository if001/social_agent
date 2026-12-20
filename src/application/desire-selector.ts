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

export type DesireExpressionContext = {
  readonly targetLabels?: readonly string[];
  readonly targetIds?: readonly string[];
  readonly selfBoundaries?: string;
  readonly relationshipBoundary?: string;
};

const expressionEmotion = (episode: EmotionEpisode): boolean => episode.status === "active" || episode.status === "residual";
const strongestEpisode = (episodes: readonly EmotionEpisode[]): EmotionEpisode | undefined => [...episodes].sort((left, right) => right.intensity - left.intensity || right.updatedAt.localeCompare(left.updatedAt))[0];

const regulatedEmotions: ReadonlySet<EmotionCode> = new Set(["anger", "jealousy", "fear", "anxiety", "sadness", "loneliness", "regret", "shame", "guilt", "boredom"]);
const directExpressionIntentions: ReadonlySet<AgentDesire["intention"]> = new Set(["express", "challenge", "protect"]);

function baseExpressionGuidance(tone: Tone, intention: AgentDesire["intention"], strong: boolean): string {
  return tone === "angry"
    ? directExpressionIntentions.has(intention)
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
}

export function desireExpressionPolicy(episodes: readonly EmotionEpisode[], intention: AgentDesire["intention"], context?: DesireExpressionContext): DesireExpression {
  const available = episodes.filter(expressionEmotion);
  const targetLabels = new Set((context?.targetLabels ?? []).map((value) => value.trim()).filter((value) => value !== ""));
  const targetIds = new Set((context?.targetIds ?? []).map((value) => value.trim()).filter((value) => value !== ""));
  const targetKnown = context !== undefined && (targetLabels.size > 0 || targetIds.size > 0);
  const targetUnresolved = context !== undefined && !targetKnown;
  const matching = targetUnresolved
    ? []
    : targetKnown
      ? available.filter((episode) => episode.targetId === undefined ? targetLabels.has(episode.targetLabel) : targetIds.has(episode.targetId))
      : available;
  const mismatch = targetUnresolved || (targetKnown && matching.length === 0);
  const outside = targetKnown ? available.filter((episode) => !matching.includes(episode)) : targetUnresolved ? available : [];
  const outsideActive = strongestEpisode(outside.filter(({ status }) => status === "active"));
  const outsideResidual = strongestEpisode(outside.filter(({ status }) => status === "residual"));
  const top = strongestEpisode(matching.length > 0 ? matching : available);
  if (top === undefined) return { tone: "neutral", intensity: "low", guidance: "通常の語調で、事実とDesireに沿って応答する。" };
  if (top.intensity < 20) {
    if (targetKnown && matching.length > 0) {
      const leak = strongestEpisode(outside);
      if (leak !== undefined && leak.intensity >= 20) {
        const leakTone = toneByEmotion[leak.emotion] ?? "neutral";
        const leakIntensity: DesireExpression["intensity"] = leak.intensity >= 70 ? "high" : "medium";
        const leakGuidance = leak.status === "residual"
          ? "対象一致の主感情は弱い。別の対象への残響が語調に漏れるが、直接の行動指示にはしない。"
          : "対象一致の主感情は弱い。対象外の感情は直接の行動指示にせず、語調の漏れとしてだけ扱う。";
        return { tone: leakTone, intensity: leakIntensity, guidance: leakGuidance };
      }
    }
    return { tone: "neutral", intensity: "low", guidance: "通常の語調で、事実とDesireに沿って応答する。" };
  }
  const tone = toneByEmotion[top.emotion] ?? "neutral";
  const intensity: DesireExpression["intensity"] = top.intensity >= 70 ? "high" : "medium";
  const strong = intensity === "high";
  const directIntention = directExpressionIntentions.has(intention);
  const hasBoundary = (context?.selfBoundaries !== undefined && context.selfBoundaries.trim() !== "") || (context?.relationshipBoundary !== undefined && context.relationshipBoundary.trim() !== "");
  let guidance: string;
  if (mismatch) {
    guidance = "現在のEventと対象が一致しない感情は、直接の行動指示にせず、語調の残響としてだけ扱う。事実とDesireに沿う。";
  } else if (context !== undefined && top.status === "residual") {
    guidance = "残響は語調へ漏れるが、今回のDesireの対象にはしない。事実とDesireに沿う。";
  } else {
    guidance = baseExpressionGuidance(tone, intention, strong);
  }
  if (!mismatch && hasBoundary && regulatedEmotions.has(top.emotion)) {
    if (top.status === "residual") {
      guidance += directIntention
        ? " 抑制がActionに及ばず、残響が語調に漏れている。"
        : " 抑制がActionに働いているが、残響が語調に漏れている。";
    } else {
      guidance += directIntention
        ? " 社会性の抑制がActionに及ばず、感情が語調と表現に漏れている。"
        : " 社会性の抑制がActionに働いている。感情を直接ぶつけず、語調と短い表現に残響として漏らす。";
      if (matching.length > 1) guidance += " 複数の感情がある。";
    }
  }
  if (!mismatch && targetKnown) {
    if (outsideActive !== undefined) guidance += " 対象外の感情は直接の行動指示にせず、語調の漏れとしてだけ扱う。";
    if (outsideResidual !== undefined) guidance += " 別の対象への残響が語調に漏れる。";
  }
  if (context !== undefined && hasBoundary) {
    guidance += " SelfのboundariesとRelationshipの境界を感情で変更しない。";
  }
  return { tone, intensity, guidance: guidance.slice(0, 1_000) };
}

export interface DesireSelector {
  select(input: AgentCoreInput, signal: AbortSignal): Promise<DesireSelection>;
}
