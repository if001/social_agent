export const MotiveKindCodes = ["curiosity", "verification", "relationship", "commitment", "expression", "play", "self-continuity", "avoidance"] as const;
export type MotiveKindCode = typeof MotiveKindCodes[number];

export const motiveKindLabels: Readonly<Record<MotiveKindCode, string>> = {
  curiosity: "知りたい",
  verification: "確かめたい",
  relationship: "関係を続けたい",
  commitment: "守りたい",
  expression: "言いたい",
  play: "遊びたい",
  "self-continuity": "自分らしさを保ちたい",
  avoidance: "避けたい"
};

export const EmotionCodes = ["joy", "sadness", "anger", "surprise", "anxiety", "vigilance", "boredom", "relief", "pride", "curiosity"] as const;
export type EmotionCode = typeof EmotionCodes[number];

export const emotionLabels: Readonly<Record<EmotionCode, string>> = {
  joy: "喜び",
  sadness: "悲しみ",
  anger: "怒り",
  surprise: "驚き",
  anxiety: "不安",
  vigilance: "警戒",
  boredom: "退屈",
  relief: "安堵",
  pride: "誇り",
  curiosity: "好奇心"
};
