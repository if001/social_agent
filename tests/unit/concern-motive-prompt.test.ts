import { describe, expect, it } from "vitest";

import { concernGenerationSystemPrompt } from "../../src/infrastructure/agent/concern-create-model.js";

describe("Concern motiveKind determination", () => {
  it("selects a primary motive from focus and input evidence", () => {
    const prompt = concernGenerationSystemPrompt("independent");
    expect(prompt).toContain("focusを決めた後");
    expect(prompt).toContain("curiosity");
    expect(prompt).toContain("既存の予測・仮説・合意・記録");
    expect(prompt).toContain("特定の相手");
    expect(prompt).toContain("self.commitments");
    expect(prompt).toContain("近い意味のmotiveを並べない");
    expect(prompt).toContain("Mood・currentDesire・話題の分類だけからmotiveKindを選ばない");
    expect(prompt).toContain("observationは今回のEvent");
    expect(prompt).toContain("experienceは今回確定した経験");
    expect(prompt).toContain("concern-formationは新規関心");
    expect(prompt).toContain("物理的な待ち合わせ");
    expect(prompt).toContain("観測情報の要求へ変換");
  });
});
