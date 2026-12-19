import { describe, expect, it } from "vitest";

import { buildContinuousDriveCandidates } from "../../src/application/continuous-drive-attention.js";

const profile = (values: Partial<{ basicCoverage: number; topicBreadth: number; topicDepth: number; personModelCoverage: number }> = {}) => ({ subjectId: "user-main", basicCoverage: 0, topicBreadth: 0, topicDepth: 0, personModelCoverage: 0, ...values });
const fields = (known: readonly string[]) => ["callName", "occupation", "location", "age", "livingSituation"].map((field) => ({ field: field as "callName" | "occupation" | "location" | "age" | "livingSituation", status: known.includes(field) ? "known" as const : "unknown" as const }));

describe("continuous drive attention", () => {
  it("FR-90: prioritizes name-gap when the name is unknown", () => {
    const candidates = buildContinuousDriveCandidates({ profile: profile({ basicCoverage: 0.1 }), nameDeficit: 1, basicFields: fields([]), personDepthLabels: ["最近の関心"], concernFocus: "論文の比較" });
    expect(candidates[0]).toMatchObject({ kind: "name-gap", source: "sociality", targetKind: "subject", targetLabel: "相手" });
    expect(candidates).toHaveLength(3);
  });

  it("FR-90: creates basic-gap including age and livingSituation", () => {
    const candidates = buildContinuousDriveCandidates({ profile: profile({ basicCoverage: 0.3 }), nameDeficit: 0, basicFields: fields(["callName"]) });
    expect(candidates.find(({ kind }) => kind === "basic-gap")?.reason).toContain("occupation");
    expect(candidates.find(({ kind }) => kind === "basic-gap")?.reason).toContain("age");
    expect(candidates.find(({ kind }) => kind === "basic-gap")?.reason).toContain("livingSituation");
  });

  it("FR-90: includes person-depth and concern and limits to top 3", () => {
    const candidates = buildContinuousDriveCandidates({ profile: profile({ basicCoverage: 1, topicBreadth: 0.2, personModelCoverage: 0.2 }), nameDeficit: 0, basicFields: fields(["callName", "occupation", "location"]), personDepthLabels: ["最近の関心", "価値観", "最近の出来事"], concernFocus: "展示の比較" });
    expect(candidates).toHaveLength(3);
    expect(candidates.map(({ kind }) => kind)).toContain("person-depth");
    expect(candidates.every(({ score }) => Number.isFinite(score))).toBe(true);
    const established = buildContinuousDriveCandidates({ profile: profile({ basicCoverage: 1, topicBreadth: 0.8, topicDepth: 0.5, personModelCoverage: 0.8 }), nameDeficit: 0, basicFields: fields(["callName", "occupation", "location"]), personDepthLabels: ["最近の関心"], concernFocus: "展示の比較" });
    expect(established.find(({ kind }) => kind === "concern")).toMatchObject({ source: "concern", targetKind: "concern", targetLabel: "展示の比較" });
  });

  it("FR-90: creates memory-gap from topic breadth and depth gaps", () => {
    const candidates = buildContinuousDriveCandidates({ profile: profile({ basicCoverage: 1, topicBreadth: 0.2, topicDepth: 0.2, personModelCoverage: 1 }), nameDeficit: 0, basicFields: fields(["callName", "occupation", "location", "age", "livingSituation"]), personDepthLabels: [], concernFocus: "展示の比較" });
    expect(candidates.find(({ kind }) => kind === "memory-gap")).toMatchObject({ label: "相手の新しい話題・経験", reason: "話題の広がり・深さがまだ少ない" });
    const noBasic = buildContinuousDriveCandidates({ profile: profile({ basicCoverage: 0, topicBreadth: 0.2, topicDepth: 0.2, personModelCoverage: 1 }), nameDeficit: 0, basicFields: fields([]), personDepthLabels: [] });
    expect(noBasic.some(({ kind }) => kind === "memory-gap")).toBe(false);
    const fullMemory = buildContinuousDriveCandidates({ profile: profile({ basicCoverage: 1, topicBreadth: 1, topicDepth: 1, personModelCoverage: 1 }), nameDeficit: 0, basicFields: fields(["callName", "occupation", "location", "age", "livingSituation"]), personDepthLabels: [] });
    expect(fullMemory.some(({ kind }) => kind === "memory-gap")).toBe(false);
  });

  it("FR-9, FR-43, FR-97: builds source and target candidates from emotion, reward and prediction", () => {
    const episode = { id: "emotion-1", agentId: "agent-a", emotion: "anger" as const, targetKind: "subject" as const, targetLabel: "アカ", causeLabel: "約束を破られた", sourceKinds: ["external" as const], intensity: 80, status: "active" as const, origin: "runtime" as const, createdAt: "2026-12-20T00:00:00.000Z", updatedAt: "2026-12-20T00:00:00.000Z" };
    const candidates = buildContinuousDriveCandidates({
      profile: profile(), nameDeficit: 0, basicFields: [], weights: { name: 0, basic: 0, person: 0, concern: 0, breadth: 0, depth: 0, model: 0, basicRamp: 0.6 },
      emotionEpisodes: [episode],
      rewardSignals: [{ targetKind: "event", targetLabel: "進展した経験", reason: "進展があった", score: 0.65 }],
      predictionContext: { agentId: "agent-a", g3Summary: "未確定の解釈", memoryCandidates: [] }
    });
    expect(candidates.map(({ source }) => source).sort()).toEqual(["emotion", "prediction", "reward"]);
    expect(candidates.find(({ source }) => source === "emotion")).toMatchObject({ kind: "emotion", targetKind: "subject", targetLabel: "アカ" });
    expect(candidates.find(({ source }) => source === "reward")).toMatchObject({ kind: "reward", targetKind: "event", targetLabel: "進展した経験" });
    expect(candidates.find(({ source }) => source === "prediction")).toMatchObject({ kind: "prediction", targetKind: "future", targetLabel: "前回の予測" });
  });

  it("FR-9: excludes residual episodes from target-bearing Desire candidates", () => {
    const base = { id: "emotion-1", agentId: "agent-a", emotion: "anger" as const, targetKind: "subject" as const, targetLabel: "現在の対象", causeLabel: "約束", sourceKinds: ["external" as const], intensity: 80, status: "active" as const, origin: "runtime" as const, createdAt: "2026-12-20T00:00:00.000Z", updatedAt: "2026-12-20T00:00:00.000Z" };
    const residual = { ...base, id: "emotion-residual", targetLabel: "残響の対象", status: "residual" as const };
    const candidates = buildContinuousDriveCandidates({
      profile: profile(), nameDeficit: 0, basicFields: [],
      weights: { name: 0, basic: 0, person: 0, concern: 0, breadth: 0, depth: 0, model: 0, basicRamp: 0.6 },
      emotionEpisodes: [base, residual]
    });
    expect(candidates.map(({ targetLabel }) => targetLabel)).toEqual(["現在の対象"]);
  });

  it("FR-90: skips blank person-depth labels and uses a stale-name reason", () => {
    const candidates = buildContinuousDriveCandidates({ profile: profile({ basicCoverage: 0.5 }), nameDeficit: 0.5, basicFields: fields(["occupation"]), personDepthLabels: ["   ", "価値観"] });
    expect(candidates.some(({ kind, label }) => kind === "person-depth" && label === "価値観")).toBe(true);
    expect(candidates.find(({ kind }) => kind === "name-gap")?.reason).toBe("名前の確認が必要");
  });
});
