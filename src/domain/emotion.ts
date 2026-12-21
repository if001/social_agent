import { z } from "zod";

const Id = z.string().trim().min(1);
const Text = z.string().trim().min(1).max(240);
const Instant = z.iso.datetime({ offset: true });

/** The emotion vocabulary is deliberately separated from transient attention states. */
export const EmotionCodes = [
  "joy",
  "sadness",
  "anger",
  "fear",
  "surprise",
  "anxiety",
  "curiosity",
  "boredom",
  "pride",
  "satisfaction",
  "relief",
  "regret",
  "shame",
  "affection",
  "gratitude",
  "loneliness",
  "guilt",
  "jealousy"
] as const;
export type EmotionCode = typeof EmotionCodes[number];

export const emotionLabels: Readonly<Record<EmotionCode, string>> = {
  joy: "喜び",
  sadness: "悲しみ",
  anger: "怒り",
  fear: "恐れ",
  surprise: "驚き",
  anxiety: "不安",
  curiosity: "好奇心",
  boredom: "退屈",
  pride: "誇り",
  satisfaction: "満足",
  relief: "安堵",
  regret: "後悔",
  shame: "恥",
  affection: "愛着",
  gratitude: "感謝",
  loneliness: "孤独",
  guilt: "罪悪感",
  jealousy: "嫉妬"
};

export const EmotionCodesSchema = z.enum(EmotionCodes).describe("感情の種類");

export const EmotionSourceCodes = ["external", "stimulation", "self", "relationship"] as const;
export type EmotionSourceCode = typeof EmotionSourceCodes[number];
export const emotionSourceLabels: Readonly<Record<EmotionSourceCode, string>> = {
  external: "外部刺激への評価",
  stimulation: "刺激の量や変化",
  self: "自己評価や内部報酬",
  relationship: "関係や規範"
};

export const EmotionTargetKindCodes = ["subject", "self", "concern", "event", "activity", "future", "situation"] as const;
export type EmotionTargetKind = typeof EmotionTargetKindCodes[number];
export const emotionTargetKindLabels: Readonly<Record<EmotionTargetKind, string>> = {
  subject: "相手",
  self: "自分",
  concern: "現在の関心",
  event: "出来事",
  activity: "活動や話題",
  future: "未来の出来事",
  situation: "状況"
};

export const EmotionEpisodeStatusCodes = ["active", "residual", "ended"] as const;
export type EmotionEpisodeStatus = typeof EmotionEpisodeStatusCodes[number];
export const EmotionEpisodeOriginCodes = ["agent", "process", "runtime"] as const;
export type EmotionEpisodeOrigin = typeof EmotionEpisodeOriginCodes[number];

export const EmotionAppraisalSchema = z.object({
  emotion: EmotionCodesSchema,
  targetKind: z.enum(EmotionTargetKindCodes).describe("感情が向いている対象の種類"),
  targetLabel: Text.describe("感情が向いている対象の自然言語ラベル。永続IDを含めない"),
  causeLabel: Text.optional().describe("感情を生んだ原因の自然言語ラベル。Event自体でよい"),
  sourceKinds: z.array(z.enum(EmotionSourceCodes)).min(1).max(2).describe("感情の発生源。複数を持つ場合は最大2つ"),
  intensity: z.number().int().min(1).max(5).describe("感情の強さ。1は弱く、5は強い")
}).strict().describe("今回のEventで生じた、または未解消の原因・対象を再評価した対象付きの感情評価");
export type EmotionAppraisal = z.infer<typeof EmotionAppraisalSchema>;

export const EmotionResolutionSchema = z.object({
  emotion: EmotionCodesSchema,
  targetKind: z.enum(EmotionTargetKindCodes),
  targetLabel: Text,
  causeLabel: Text.optional().describe("原因まで特定できている場合だけ指定する")
}).strict().describe("今回のEventで解消したactiveな感情");
export type EmotionResolution = z.infer<typeof EmotionResolutionSchema>;

export const EmotionEpisodeSchema = z.object({
  id: Id,
  agentId: Id,
  emotion: EmotionCodesSchema,
  targetKind: z.enum(EmotionTargetKindCodes),
  targetLabel: Text,
  targetId: Id.optional(),
  causeLabel: Text.optional(),
  causeEventId: Id.optional(),
  sourceKinds: z.array(z.enum(EmotionSourceCodes)).min(1).max(4),
  intensity: z.number().int().min(0).max(100).describe("保存時の強度。モデル出力の1〜5を20倍した値"),
  status: z.enum(EmotionEpisodeStatusCodes),
  origin: z.enum(EmotionEpisodeOriginCodes),
  resolvedAt: Instant.optional(),
  createdAt: Instant,
  updatedAt: Instant
}).strict();
export type EmotionEpisode = z.infer<typeof EmotionEpisodeSchema>;

export const EmotionEpisodeViewSchema = z.object({
  emotion: EmotionCodesSchema,
  targetKind: z.enum(EmotionTargetKindCodes).optional(),
  targetLabel: Text.optional(),
  causeLabel: Text.optional(),
  sourceKinds: z.array(z.enum(EmotionSourceCodes)).min(1).max(4),
  intensity: z.number().int().min(1).max(5),
  status: z.enum(["active", "residual"])
}).strict().superRefine((value, context) => {
  if (value.status === "active" && (value.targetKind === undefined || value.targetLabel === undefined)) {
    context.addIssue({ code: "custom", message: "active EmotionEpisodeView requires a target" });
  }
}).describe("Agentへ渡す感情のID-free view。residualは対象を持たない残響");
export type EmotionEpisodeView = z.infer<typeof EmotionEpisodeViewSchema>;

/**
 * Event-based time profiles. These are not user configuration; they describe
 * how long each kind of emotion tends to remain and how much becomes residual
 * when its target is resolved.
 */
export const EmotionProfiles: Readonly<Record<EmotionCode, { readonly halfLifeEvents: number; readonly residualRate: number }>> = {
  joy: { halfLifeEvents: 3, residualRate: 0.2 },
  sadness: { halfLifeEvents: 5, residualRate: 0.35 },
  anger: { halfLifeEvents: 4, residualRate: 0.45 },
  fear: { halfLifeEvents: 3, residualRate: 0.3 },
  surprise: { halfLifeEvents: 1, residualRate: 0.05 },
  anxiety: { halfLifeEvents: 4, residualRate: 0.3 },
  curiosity: { halfLifeEvents: 3, residualRate: 0.1 },
  boredom: { halfLifeEvents: 3, residualRate: 0.15 },
  pride: { halfLifeEvents: 5, residualRate: 0.3 },
  satisfaction: { halfLifeEvents: 4, residualRate: 0.25 },
  relief: { halfLifeEvents: 3, residualRate: 0.1 },
  regret: { halfLifeEvents: 5, residualRate: 0.35 },
  shame: { halfLifeEvents: 5, residualRate: 0.35 },
  affection: { halfLifeEvents: 6, residualRate: 0.25 },
  gratitude: { halfLifeEvents: 4, residualRate: 0.15 },
  loneliness: { halfLifeEvents: 6, residualRate: 0.3 },
  guilt: { halfLifeEvents: 5, residualRate: 0.3 },
  jealousy: { halfLifeEvents: 5, residualRate: 0.35 }
};

export function emotionProfile(emotion: EmotionCode) {
  return EmotionProfiles[emotion];
}

export function emotionDecayFactor(emotion: EmotionCode): number {
  return Math.pow(0.5, 1 / emotionProfile(emotion).halfLifeEvents);
}

/** Stored intensity is 0..100; a model-facing appraisal is 1..5. */
export function emotionViewIntensity(intensity: number): number {
  return Math.max(1, Math.min(5, Math.round(intensity / 20)));
}

export function toEmotionEpisodeView(episode: EmotionEpisode): EmotionEpisodeView {
  const common = {
    emotion: episode.emotion,
    sourceKinds: episode.sourceKinds,
    intensity: emotionViewIntensity(episode.intensity),
    status: episode.status === "active" ? "active" as const : "residual" as const
  };
  if (episode.status !== "active") return EmotionEpisodeViewSchema.parse(common);
  return EmotionEpisodeViewSchema.parse({
    ...common,
    targetKind: episode.targetKind,
    targetLabel: episode.targetLabel,
    ...(episode.causeLabel === undefined ? {} : { causeLabel: episode.causeLabel })
  });
}

export function describeEmotionEpisodeView(view: EmotionEpisodeView): string {
  if (view.status === "residual") {
    return `${emotionLabels[view.emotion] ?? view.emotion}の残響（強さ ${String(view.intensity)}）`;
  }
  return `${emotionLabels[view.emotion] ?? view.emotion}（対象: ${view.targetLabel ?? "不明"}、強さ ${String(view.intensity)}）`;
}
