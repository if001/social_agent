import { describe, expect, it } from "vitest";

import { applyEmotionEvent, resolveEmotionTargetId } from "../../src/application/emotion-runtime.js";
import { EmotionEpisodeSchema, toEmotionEpisodeView, type EmotionEpisode } from "../../src/domain/emotion.js";

const at = "2026-12-19T00:00:00.000Z";
const episode = (overrides: Partial<EmotionEpisode> = {}): EmotionEpisode => EmotionEpisodeSchema.parse({
  id: "episode-1",
  agentId: "agent-a",
  emotion: "anger",
  targetKind: "subject",
  targetLabel: "アカ",
  causeLabel: "約束を破られた",
  sourceKinds: ["external"],
  intensity: 80,
  status: "active",
  origin: "agent",
  createdAt: at,
  updatedAt: at,
  ...overrides
});

describe("FR-9: target identity and resolution", () => {
  const context = { agentId: "agent-a", eventId: "event-1", subjectId: "user-main", activeConcernId: "concern-1", activeConcernFocus: "展示の比較", subjectLabels: ["アオ", "ユーザー", "user"] };

  it("resolves subject, self, event, and concern targets to canonical IDs", () => {
    expect(resolveEmotionTargetId(context, { targetKind: "subject", targetLabel: "アオ" })).toBe("user-main");
    expect(resolveEmotionTargetId(context, { targetKind: "self", targetLabel: "自分" })).toBe("agent-a");
    expect(resolveEmotionTargetId(context, { targetKind: "event", targetLabel: "出来事" })).toBe("event-1");
    expect(resolveEmotionTargetId(context, { targetKind: "concern", targetLabel: "展示の比較" })).toBe("concern-1");
    expect(resolveEmotionTargetId(context, { targetKind: "subject", targetLabel: "別の相手" })).toBeUndefined();
    expect(resolveEmotionTargetId(context, { targetKind: "activity", targetLabel: "同じ作業" })).toBeUndefined();
  });

  it("FR-9: resolves a known non-current subject by its runtime alias", () => {
    const aliasContext = { agentId: "agent-a", eventId: "event-1", subjectId: "user-main", subjectLabels: ["現在の相手"], subjectAliases: [{ subjectId: "user-aka", label: "アカ" }] };
    expect(resolveEmotionTargetId(aliasContext, { targetKind: "subject", targetLabel: "現在の相手" })).toBe("user-main");
    expect(resolveEmotionTargetId(aliasContext, { targetKind: "subject", targetLabel: "アカ" })).toBe("user-aka");
    expect(resolveEmotionTargetId(aliasContext, { targetKind: "subject", targetLabel: "未知" })).toBeUndefined();
    expect(resolveEmotionTargetId({ ...aliasContext, subjectAliases: [{ subjectId: "user-aka", label: "アカ" }, { subjectId: "user-shiro", label: "アカ" }] }, { targetKind: "subject", targetLabel: "アカ" })).toBeUndefined();
    const resolved = applyEmotionEvent({
      agentId: "agent-a", eventId: "event-2", occurredAt: at,
      episodes: [episode({ id: "episode-aka", targetId: "user-aka", targetLabel: "アカ", intensity: 100 })],
      resolutions: [{ emotion: "anger", targetKind: "subject", targetLabel: "アカ" }],
      resolveTargetId: (target, phase) => phase === "resolution" ? resolveEmotionTargetId(aliasContext, target) : undefined,
      newId: () => "unused"
    });
    expect(resolved.episodes[0]).toMatchObject({ status: "residual", intensity: 37 });
  });

  it("matches resolutions by canonical target ID before the label", () => {
    const matching = applyEmotionEvent({
      agentId: "agent-a", eventId: "event-2", occurredAt: at,
      episodes: [episode({ id: "episode-target", targetLabel: "アオ", targetId: "user-main", intensity: 100 })],
      resolutions: [{ emotion: "anger", targetKind: "subject", targetLabel: "別名" }],
      resolveTargetId: () => "user-main",
      newId: () => "unused"
    });
    expect(matching.episodes[0]).toMatchObject({ status: "residual", intensity: 37 });

    const mismatched = applyEmotionEvent({
      agentId: "agent-a", eventId: "event-3", occurredAt: at,
      episodes: [episode({ id: "episode-target", targetLabel: "アオ", targetId: "user-main", intensity: 100 })],
      resolutions: [{ emotion: "anger", targetKind: "subject", targetLabel: "アオ" }],
      resolveTargetId: () => "another-subject",
      newId: () => "unused"
    });
    expect(mismatched.episodes[0]?.status).toBe("active");
  });

  it("keeps event-target resolutions label-based and rejects label fallback for ID-bearing subjects", () => {
    const eventResolution = applyEmotionEvent({
      agentId: "agent-a", eventId: "event-5", occurredAt: at,
      episodes: [episode({ id: "event-target", targetKind: "event", targetLabel: "挨拶", targetId: "event-old", intensity: 100 })],
      resolutions: [{ emotion: "anger", targetKind: "event", targetLabel: "挨拶" }],
      resolveTargetId: (_target, phase) => phase === "resolution" ? undefined : "event-5",
      newId: () => "unused"
    });
    expect(eventResolution.episodes[0]?.status).toBe("residual");

    const subjectResolution = applyEmotionEvent({
      agentId: "agent-a", eventId: "event-6", occurredAt: at,
      episodes: [episode({ id: "subject-target", targetLabel: "ユーザー", targetId: "user-main", intensity: 100 })],
      resolutions: [{ emotion: "anger", targetKind: "subject", targetLabel: "ユーザー" }],
      resolveTargetId: () => undefined,
      newId: () => "unused"
    });
    expect(subjectResolution.episodes[0]?.status).toBe("active");
  });

  it("stores a resolved canonical ID on a new appraisal", () => {
    const result = applyEmotionEvent({
      agentId: "agent-a", eventId: "event-4", occurredAt: at, episodes: [],
      appraisals: [{ emotion: "joy", targetKind: "subject", targetLabel: "アオ", sourceKinds: ["external"], intensity: 3 }],
      resolveTargetId: () => "user-main",
      newId: () => "episode-1"
    });
    expect(result.episodes[0]).toMatchObject({ id: "episode-1", targetKind: "subject", targetLabel: "アオ", targetId: "user-main" });
  });
});

describe("FR-9: target-directed emotion episodes", () => {
  it("keeps simultaneous emotions for different targets and causes", () => {
    const result = applyEmotionEvent({
      agentId: "agent-a",
      eventId: "event-1",
      occurredAt: at,
      episodes: [episode(), episode({ id: "episode-2", targetLabel: "ユーザー", causeLabel: "返答が遅い" })],
      appraisals: [{ emotion: "joy", targetKind: "event", targetLabel: "問題の解決", sourceKinds: ["external"], intensity: 4 }],
      newId: () => "episode-3"
    });
    expect(result.episodes.map(({ emotion, targetLabel }) => [emotion, targetLabel])).toEqual([
      ["anger", "アカ"],
      ["anger", "ユーザー"],
      ["joy", "問題の解決"]
    ]);
    expect(result.episodes[0]?.intensity).toBeLessThan(80);
    expect(result.episodes[2]).toMatchObject({ id: "episode-3", origin: "agent", intensity: 80, status: "active" });
  });

  it("can resolve one target while leaving another target active", () => {
    const result = applyEmotionEvent({
      agentId: "agent-a",
      eventId: "event-2",
      occurredAt: at,
      episodes: [episode({ intensity: 100 }), episode({ id: "episode-2", targetLabel: "ユーザー", intensity: 100 })],
      resolutions: [{ emotion: "anger", targetKind: "subject", targetLabel: "アカ" }],
      newId: () => "unused"
    });
    expect(result.episodes[0]).toMatchObject({ status: "residual", intensity: 37 });
    expect(result.episodes[1]?.status).toBe("active");
    expect(toEmotionEpisodeView(result.episodes[0] as EmotionEpisode)).toEqual({
      emotion: "anger",
      sourceKinds: ["external"],
      intensity: 2,
      status: "residual"
    });
  });

  it("keeps separate causes for the same emotion and target", () => {
    const result = applyEmotionEvent({
      agentId: "agent-a",
      eventId: "event-3",
      occurredAt: at,
      episodes: [episode()],
      appraisals: [{ emotion: "anger", targetKind: "subject", targetLabel: "アカ", causeLabel: "説明を省かれた", sourceKinds: ["relationship"], intensity: 3 }],
      newId: () => "episode-2"
    });
    expect(result.episodes).toHaveLength(2);
    expect(result.episodes[1]).toMatchObject({ causeLabel: "説明を省かれた", sourceKinds: ["relationship"] });
  });

  it("merges repeated appraisal for the same target and cause", () => {
    const result = applyEmotionEvent({
      agentId: "agent-a",
      eventId: "event-4",
      occurredAt: at,
      episodes: [episode({ intensity: 10 })],
      appraisals: [{ emotion: "anger", targetKind: "subject", targetLabel: "アカ", causeLabel: "約束を破られた", sourceKinds: ["relationship"], intensity: 2 }],
      newId: () => "unused"
    });
    expect(result.episodes).toHaveLength(1);
    expect(result.episodes[0]).toMatchObject({ intensity: 48, sourceKinds: ["external", "relationship"], causeEventId: "event-4" });
  });

  it("FR-9: does not double-add a ProcessState appraisal that matches an Agent Core appraisal", () => {
    const appraisal = { emotion: "boredom" as const, targetKind: "activity" as const, targetLabel: "比較", causeLabel: "同じ意図の反復", sourceKinds: ["stimulation" as const], intensity: 2 };
    const result = applyEmotionEvent({
      agentId: "agent-a",
      eventId: "event-dedupe",
      occurredAt: at,
      episodes: [],
      appraisals: [appraisal],
      processAppraisals: [appraisal],
      newId: () => "episode-dedupe"
    });
    expect(result.episodes).toHaveLength(1);
    expect(result.episodes[0]).toMatchObject({ intensity: 40, sourceKinds: ["stimulation"] });
  });

  it("FR-9: canonical target IDs prevent duplicate ProcessState appraisals despite different labels", () => {
    const agent = { emotion: "boredom" as const, targetKind: "subject" as const, targetLabel: "アオ", causeLabel: "同じ原因", sourceKinds: ["stimulation" as const], intensity: 2 };
    const process = { ...agent, targetLabel: "Aオ" };
    const resolved = applyEmotionEvent({
      agentId: "agent-a", eventId: "event-canonical", occurredAt: at, episodes: [],
      appraisals: [agent], processAppraisals: [process],
      resolveTargetId: () => "user-main", newId: () => "episode-canonical"
    });
    expect(resolved.episodes).toHaveLength(1);
    expect(resolved.episodes[0]).toMatchObject({ targetId: "user-main", intensity: 40 });

    const sameLabel = { ...agent, targetLabel: "同じ" };
    let calls = 0;
    const different = applyEmotionEvent({
      agentId: "agent-a", eventId: "event-canonical-2", occurredAt: at, episodes: [],
      appraisals: [sameLabel], processAppraisals: [{ ...sameLabel }],
      resolveTargetId: () => (calls += 1) <= 2 ? "user-aka" : "user-shiro", newId: () => "unused"
    });
    expect(different.episodes).toHaveLength(2);
  });

  it("FR-9: preserves an active future-targeted emotion while the known future Event approaches", () => {
    const future = episode({ emotion: "anxiety", targetKind: "future", targetLabel: "明日の予定", causeLabel: "結果が未確定", intensity: 80 });
    const preserved = applyEmotionEvent({ agentId: "agent-a", eventId: "event-future", occurredAt: at, episodes: [future], futureProximity: { approaching: true }, newId: () => "unused" });
    expect(preserved.episodes[0]).toMatchObject({ status: "active", intensity: 80 });
    const decayed = applyEmotionEvent({ agentId: "agent-a", eventId: "event-future", occurredAt: at, episodes: [future], futureProximity: { approaching: false }, newId: () => "unused" });
    expect(decayed.episodes[0]!.intensity).toBeLessThan(80);
  });

  it("decays residual episodes by Event time", () => {
    const result = applyEmotionEvent({
      agentId: "agent-a",
      eventId: "event-5",
      occurredAt: at,
      episodes: [episode({ status: "residual", intensity: 20 })],
      newId: () => "unused"
    });
    expect(result.episodes[0]).toMatchObject({ status: "residual", intensity: 16 });
  });

  it("FR-9: decays every residual episode beyond the twelfth", () => {
    const result = applyEmotionEvent({
      agentId: "agent-a",
      eventId: "event-many",
      occurredAt: at,
      episodes: Array.from({ length: 13 }, (_, index) => episode({ id: `episode-${String(index)}`, status: "residual", intensity: 20, targetLabel: `対象-${String(index)}`, causeLabel: `原因-${String(index)}` })),
      newId: () => "unused"
    });
    expect(result.episodes).toHaveLength(13);
    expect(result.episodes.every(({ status, intensity }) => status === "residual" && intensity === 16)).toBe(true);
  });

  it("ends an episode when intensity falls below the floor", () => {
    const result = applyEmotionEvent({
      agentId: "agent-a",
      eventId: "event-6",
      occurredAt: at,
      episodes: [episode({ status: "residual", intensity: 1 })],
      newId: () => "unused"
    });
    expect(result.episodes[0]).toMatchObject({ status: "ended", intensity: 0 });
  });
});
