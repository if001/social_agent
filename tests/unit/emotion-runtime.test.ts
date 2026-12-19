import { describe, expect, it } from "vitest";

import { applyEmotionEvent } from "../../src/application/emotion-runtime.js";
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
