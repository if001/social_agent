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
