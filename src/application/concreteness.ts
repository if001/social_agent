const ABSTRACT_TERMS = ["あり方", "関係性", "仕組み", "可能性", "本質", "プロセス", "方向性", "テーマ", "関心", "深掘り", "探究", "考察"];
const ABSTRACT_ONLY = new RegExp(`^(?:\\s*(?:${ABSTRACT_TERMS.join("|")})\\s*[をにがはでと、。]*)+$`, "u");

/** Rejects labels made only of generic framing words. It does not judge topic quality. */
export function isAbstractOnly(value: string): boolean {
  const normalized = value.trim();
  if (normalized === "") return true;
  if (ABSTRACT_ONLY.test(normalized)) return true;
  const stripped = ABSTRACT_TERMS.reduce((current, term) => current.replaceAll(term, ""), normalized).replace(/[\s、。・/]/gu, "");
  return stripped.length < 3;
}
