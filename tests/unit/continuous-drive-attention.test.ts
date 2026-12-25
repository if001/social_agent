import { describe, expect, it } from "vitest";

import { applyCurrentPredictionRewardSignals, buildContinuousDriveCandidates, buildRewardSignals, refreshPredictionAttentionCandidate } from "../../src/application/continuous-drive-attention.js";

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

  it("FR-9, FR-87: derives R_t from progress, failure, ProcessState, Tool failures and prediction error", () => {
    const signals = buildRewardSignals({
      progressChanged: true,
      runFailure: true,
      toolFailureCount: 1,
      processState: { activityStreak: 2, recentActivityCount: 4, recentActivityShare: 0.7, interruptionCount: 1, continuousEngagement: 3, selfInitiatedRatio: 0.2, toolCallLoad: 8 },
      concernUnresolved: true,
      predictionContext: { agentId: "agent-a", previousPrediction: { id: "prediction-1", createdAt: "2026-12-20T00:00:00.000Z", output: { predictions: { g1: { candidates: [] }, g2: { candidates: [] } }, predictionEvaluations: [{ group: "g1", match: "unexpected", surprise: "high", interpretation: "予想と違った" }] } }, memoryCandidates: [] }
    });
    expect(signals).toContainEqual(expect.objectContaining({ targetLabel: "進展した経験" }));
    expect(signals).toContainEqual(expect.objectContaining({ targetLabel: "失敗した実行" }));
    expect(signals).toContainEqual(expect.objectContaining({ targetLabel: "失敗したTool実行" }));
    expect(signals).toContainEqual(expect.objectContaining({ targetLabel: "反復した活動" }));
    expect(signals).not.toContainEqual(expect.objectContaining({ targetLabel: "受け身のやり取り" }));
    expect(signals).toContainEqual(expect.objectContaining({ targetLabel: "Tool実行量が多い" }));
    expect(signals).toContainEqual(expect.objectContaining({ targetLabel: "未解消のConcern" }));
    expect(signals).toContainEqual(expect.objectContaining({ targetLabel: "予測と違った出来事" }));
  });

  it("FR-9: adds G3 findings/hypotheses/evaluations and formed Experience Memories to R_t", () => {
    const signals = buildRewardSignals({ progressChanged: false, runFailure: false, toolFailureCount: 0, experienceMemoryCount: 2, predictionContext: { agentId: "agent-a", g3Summary: "G3", g3: { findings: ["確認済み"], hypotheses: ["未確定"], evaluations: [{ hypothesis: "未確定", verdict: "supported", evidence: "根拠", uncertainty: "low" }] }, memoryCandidates: [] } });
    expect(signals).toContainEqual(expect.objectContaining({ targetLabel: "G3の調査結果", reason: expect.stringContaining("finding: 確認済み") }));
    expect(signals).toContainEqual(expect.objectContaining({ targetLabel: "G3の調査結果", reason: expect.stringContaining("evaluation: 未確定 -> supported") }));
    expect(signals).toContainEqual(expect.objectContaining({ targetLabel: "経験が記憶として固定された", reason: expect.stringContaining("2件") }));
    expect(buildRewardSignals({ progressChanged: false, runFailure: false, toolFailureCount: 0, experienceMemoryCount: 0 })).not.toContainEqual(expect.objectContaining({ targetLabel: "経験が記憶として固定された" }));
  });

  it("FR-9: prioritizes G3 and current prediction signals over aggregate R_t signals", () => {
    const aggregate = { progressChanged: true, runFailure: true, toolFailureCount: 1, concernUnresolved: true, experienceMemoryCount: 1, processState: { activityStreak: 2, recentActivityCount: 4, recentActivityShare: 0.7, interruptionCount: 1, continuousEngagement: 3, selfInitiatedRatio: 0.2, toolCallLoad: 8 }, currentActivityLabel: "比較", currentIntention: "verify" };
    const signals = buildRewardSignals({ ...aggregate, includePredictionError: true, predictionContext: { agentId: "agent-a", g3Summary: "G3", g3: { findings: ["f"], hypotheses: [], evaluations: [] }, previousPrediction: { id: "p", createdAt: "2026-12-20T00:00:00.000Z", output: { predictions: { g1: { candidates: [] }, g2: { candidates: [] } }, predictionEvaluations: [{ group: "g2", match: "unexpected", surprise: "high", interpretation: "差" }] } }, memoryCandidates: [] } });
    expect(signals).toContainEqual(expect.objectContaining({ targetLabel: "G3の調査結果" }));
    expect(signals).toContainEqual(expect.objectContaining({ targetLabel: "予測と違った出来事" }));
  });

  it("FR-129: non-direct Events do not reuse an older prediction error", () => {
    const predictionContext = { agentId: "agent-a", previousPrediction: { id: "prediction-2", createdAt: "2026-12-20T00:00:00.000Z", output: { predictions: { g1: { candidates: [] }, g2: { candidates: [] } }, predictionEvaluations: [{ group: "g2" as const, match: "unexpected" as const, surprise: "medium" as const, interpretation: "古い誤差" }] } }, memoryCandidates: [] };
    const stale = buildRewardSignals({ progressChanged: false, runFailure: false, toolFailureCount: 0, predictionContext, includePredictionError: false });
    expect(stale).not.toContainEqual(expect.objectContaining({ targetLabel: "予測と違った出来事" }));
    const direct = buildRewardSignals({ progressChanged: false, runFailure: false, toolFailureCount: 0, predictionContext });
    expect(direct).toContainEqual(expect.objectContaining({ targetLabel: "予測と違った出来事" }));
  });

  it("FR-9: replaces the stale prediction signal with the current prediction evaluation", () => {
    const signals = applyCurrentPredictionRewardSignals([{ targetKind: "event", targetLabel: "予測と違った出来事", reason: "古い予測誤差", score: 0.7 }], { agentId: "agent-a", previousPrediction: { id: "prediction-2", createdAt: "2026-12-20T00:00:00.000Z", output: { predictions: { g1: { candidates: [] }, g2: { candidates: [] } }, predictionEvaluations: [{ group: "g2", match: "unexpected", surprise: "medium", interpretation: "新しい観測との差" }] } }, memoryCandidates: [] });
    expect(signals).toEqual([expect.objectContaining({ targetLabel: "予測と違った出来事", reason: expect.stringContaining("g2 unexpected / medium") })]);
  });

  it("FR-9: refreshes G3 and prediction reward candidates with current R_t", () => {
    const candidates = refreshPredictionAttentionCandidate([], [{ targetKind: "event", targetLabel: "G3の調査結果", reason: "G3", score: 0.5 }, { targetKind: "event", targetLabel: "予測と違った出来事", reason: "現在", score: 0.7 }]);
    expect(candidates).toContainEqual(expect.objectContaining({ source: "reward", targetLabel: "G3の調査結果" }));
    expect(candidates).toContainEqual(expect.objectContaining({ source: "reward", targetLabel: "予測と違った出来事" }));
  });

  it("FR-9: keeps current prediction signal when the base R_t is full", () => {
    const base = Array.from({ length: 8 }, (_, index) => ({ targetKind: "activity" as const, targetLabel: `signal-${String(index)}`, reason: "集約", score: 0.5 }));
    const signals = applyCurrentPredictionRewardSignals(base, { agentId: "agent-a", previousPrediction: { id: "p", createdAt: "2026-12-20T00:00:00.000Z", output: { predictions: { g1: { candidates: [] }, g2: { candidates: [] } }, predictionEvaluations: [{ group: "g2", match: "unexpected", surprise: "high", interpretation: "差" }] } }, memoryCandidates: [] });
    expect(signals).toContainEqual(expect.objectContaining({ targetLabel: "予測と違った出来事" }));
  });

  it("FR-9: refreshes the prediction reward candidate with current R_t", () => {
    const candidates = refreshPredictionAttentionCandidate([{ source: "reward", kind: "reward", targetKind: "event", targetLabel: "予測と違った出来事", label: "予測と違った出来事", reason: "古い", score: 0.7 }], [{ targetKind: "event", targetLabel: "予測と違った出来事", reason: "現在の予測誤差", score: 0.7 }]);
    expect(candidates).toEqual([expect.objectContaining({ source: "reward", targetLabel: "予測と違った出来事", reason: "現在の予測誤差" })]);
  });

  it("FR-9: promotes the next candidate from the full pool when the prediction error disappears", () => {
    const pool = [
      { source: "reward", kind: "reward", targetKind: "event", targetLabel: "予測と違った出来事", label: "予測と違った出来事", reason: "古い予測誤差", score: 0.7 },
      { source: "reward", kind: "reward", targetKind: "event", targetLabel: "進展した経験", label: "進展した経験", reason: "進展", score: 0.65 },
      { source: "concern", kind: "concern", targetKind: "concern", targetLabel: "現在の関心", label: "現在の関心", reason: "Concern", score: 0.6 },
      { source: "prediction", kind: "prediction", targetKind: "future", targetLabel: "前回の予測", label: "前回の予測との差", reason: "予測", score: 0.55 }
    ] as const;
    const refreshed = refreshPredictionAttentionCandidate(pool, [], { agentId: "agent-a", g3Summary: "未確定の解釈", memoryCandidates: [] });
    expect(refreshed).toHaveLength(3);
    expect(refreshed.some(({ label }) => label === "前回の予測との差")).toBe(true);
    expect(refreshed.some(({ targetLabel }) => targetLabel === "予測と違った出来事")).toBe(false);
  });

  it("FR-9: introduces a prediction candidate when the current prediction context now has one", () => {
    const refreshed = refreshPredictionAttentionCandidate([
      { source: "reward", kind: "reward", targetKind: "event", targetLabel: "進展した経験", label: "進展した経験", reason: "進展", score: 0.65 },
      { source: "concern", kind: "concern", targetKind: "concern", targetLabel: "現在の関心", label: "現在の関心", reason: "Concern", score: 0.6 }
    ], [], { agentId: "agent-a", g3Summary: "未確定の解釈", memoryCandidates: [] });
    expect(refreshed).toHaveLength(3);
    expect(refreshed.some(({ source, label }) => source === "prediction" && label === "前回の予測との差")).toBe(true);
  });

  it("FR-43, FR-97: adds Memory, history, Self boundary, and relationship-repair candidates", () => {
    const input = { id: "emotion-negative", agentId: "agent-a", emotion: "anger" as const, targetKind: "subject" as const, targetLabel: "現在の相手", targetId: "user-main", causeLabel: "境界を越えた", sourceKinds: ["relationship" as const], intensity: 80, status: "active" as const, origin: "runtime" as const, createdAt: "2026-12-20T00:00:00.000Z", updatedAt: "2026-12-20T00:00:00.000Z" };
    const candidates = buildContinuousDriveCandidates({
      profile: { ...profile({ basicCoverage: 1, topicBreadth: 1, topicDepth: 1, personModelCoverage: 1 }), subjectId: "" }, subjectId: "user-main", nameDeficit: 0, basicFields: [], weights: { name: 0, basic: 0, person: 0, concern: 0, breadth: 0, depth: 0, model: 0, basicRamp: 0.6 },
      memories: [{ content: "過去の比較経験" }], histories: [{ content: "直近の会話" }], selfBoundaries: "境界を守る", emotionEpisodes: [input]
    }, 16);
    expect(candidates.map(({ source, kind }) => `${source}:${kind}`)).toEqual(expect.arrayContaining(["memory:memory", "memory:history", "self:self-boundary", "relationship:relationship-repair"]));
  });

  it("FR-43: does not treat a negative emotion toward the self as a relationship repair", () => {
    const selfEmotion = { id: "self-emotion", agentId: "agent-a", emotion: "anger" as const, targetKind: "subject" as const, targetLabel: "自分", targetId: "agent-a", causeLabel: "失敗", sourceKinds: ["self" as const], intensity: 80, status: "active" as const, origin: "runtime" as const, createdAt: "2026-12-20T00:00:00.000Z", updatedAt: "2026-12-20T00:00:00.000Z" };
    const candidates = buildContinuousDriveCandidates({ profile: { ...profile({ basicCoverage: 1, topicBreadth: 1, topicDepth: 1, personModelCoverage: 1 }), subjectId: "" }, subjectId: "agent-a", nameDeficit: 0, basicFields: [], weights: { name: 0, basic: 0, person: 0, concern: 0, breadth: 0, depth: 0, model: 0, basicRamp: 0.6 }, emotionEpisodes: [selfEmotion] }, 16);
    expect(candidates.some(({ kind }) => kind === "relationship-repair")).toBe(false);
  });

  it("FR-43: turns G_t SelfChange into a metacognition candidate", () => {
    const candidates = buildContinuousDriveCandidates({ profile: profile({ basicCoverage: 1, topicBreadth: 1, topicDepth: 1, personModelCoverage: 1 }), nameDeficit: 0, basicFields: [], weights: { name: 0, basic: 0, person: 0, concern: 0, breadth: 0, depth: 0, model: 0, basicRamp: 0.6 }, metacognition: { selfChange: "自己変化: 関係理解が深まった 保持: 他の関係 理由: 継続 不確実性: 小さい" } });
    expect(candidates).toContainEqual(expect.objectContaining({ source: "metacognition", kind: "metacognition", targetKind: "self" }));
  });

  it("FR-9: turns at most five active emotion episodes into candidates despite a larger parallel set", () => {
    const episodes = Array.from({ length: 20 }, (_, index) => ({
      id: `emotion-${String(index)}`, agentId: "agent-a", emotion: "curiosity" as const, targetKind: "subject" as const, targetLabel: `target-${String(index)}`,
      sourceKinds: ["external" as const], intensity: 80, status: "active" as const, origin: "runtime" as const, createdAt: "2026-12-20T00:00:00.000Z", updatedAt: "2026-12-20T00:00:00.000Z"
    }));
    const candidates = buildContinuousDriveCandidates({
      profile: profile(), nameDeficit: 0, basicFields: [],
      weights: { name: 0, basic: 0, person: 0, concern: 0, breadth: 0, depth: 0, model: 0, basicRamp: 0.6 },
      emotionEpisodes: episodes
    }, 20);
    expect(candidates).toHaveLength(5);
    expect(candidates.every(({ source }) => source === "emotion")).toBe(true);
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
