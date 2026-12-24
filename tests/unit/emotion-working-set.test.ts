import { describe, expect, it } from "vitest";

import { EMOTION_WORKING_SET_LIMIT, selectEmotionWorkingSet } from "../../src/application/emotion-working-set.js";
import type { EmotionEpisode } from "../../src/domain/emotion.js";

const episode = (id: string, emotion: EmotionEpisode["emotion"], targetLabel: string, options: { intensity?: number; causeLabel?: string; status?: EmotionEpisode["status"]; updatedAt?: string } = {}): EmotionEpisode => ({
  id, agentId: "agent-a", emotion, targetKind: "subject", targetLabel, causeLabel: options.causeLabel ?? "出来事",
  sourceKinds: ["external"], intensity: options.intensity ?? 50, status: options.status ?? "active", origin: "agent",
  createdAt: "2026-12-20T00:00:00.000Z", updatedAt: options.updatedAt ?? "2026-12-20T00:00:00.000Z"
});

describe("emotion working set", () => {
  it("FR-9: limits the decision set to five and keeps the source collection unchanged", () => {
    const episodes = Array.from({ length: 8 }, (_, index) => episode(`e-${String(index)}`, "curiosity", `target-${String(index)}`, { intensity: 80 - index }));
    const workingSet = selectEmotionWorkingSet(episodes);
    expect(workingSet).toHaveLength(EMOTION_WORKING_SET_LIMIT);
    expect(workingSet.map(({ id }) => id)).toEqual(["e-0", "e-1", "e-2", "e-3", "e-4"]);
    expect(episodes).toHaveLength(8);
  });

  it("FR-9: puts current-target episodes before stronger episodes aimed elsewhere", () => {
    const episodes = [episode("other", "anger", "別の相手", { intensity: 100 }), episode("current", "anger", "アカ", { intensity: 25 })];
    expect(selectEmotionWorkingSet(episodes, { targetLabels: ["アカ"] }).map(({ id }) => id)).toEqual(["current", "other"]);
  });

  it("FR-9: groups active episodes by emotion and target while retaining separate causes", () => {
    const episodes = [
      episode("a1", "anger", "アカ", { intensity: 60, causeLabel: "約束を破られた" }),
      episode("a2", "anger", "アカ", { intensity: 80, causeLabel: "説明を省かれた" }),
      episode("a3", "anger", "アカ", { intensity: 40, causeLabel: "遅刻" })
    ];
    expect(selectEmotionWorkingSet(episodes).map(({ id }) => id)).toEqual(["a2"]);
    expect(episodes.map(({ id }) => id)).toEqual(["a1", "a2", "a3"]);
  });

  it("FR-9: preserves the strongest out-of-target residual when five target matches exist", () => {
    const target = (emotion: EmotionEpisode["emotion"]) => episode(`target-${emotion}`, emotion, "アカ", { intensity: 90 });
    const episodes = [target("joy"), target("sadness"), target("anger"), target("fear"), target("anxiety"), episode("outside-residual", "pride", "別の相手", { intensity: 30, status: "residual" })];
    const selected = selectEmotionWorkingSet(episodes, { targetLabels: ["アカ"] });
    expect(selected).toHaveLength(5);
    expect(selected.map(({ id }) => id)).toContain("outside-residual");
    expect(selected.filter(({ targetLabel }) => targetLabel === "アカ")).toHaveLength(4);
    const activeOutside = episode("outside-active", "pride", "別の相手", { intensity: 100 });
    expect(selectEmotionWorkingSet([...episodes.slice(0, 5), activeOutside], { targetLabels: ["アカ"] }).map(({ id }) => id)).toEqual(["target-anger", "target-anxiety", "target-fear", "target-joy", "target-sadness"]);
  });

  it("FR-9: uses newest updatedAt as a tie-break after intensity", () => {
    const episodes = [
      episode("older", "anger", "アカ", { intensity: 60, updatedAt: "2026-12-20T00:00:00.000Z" }),
      episode("newer", "anger", "別の相手", { intensity: 60, updatedAt: "2026-12-21T00:00:00.000Z" })
    ];
    expect(selectEmotionWorkingSet(episodes, { limit: 1 }).map(({ id }) => id)).toEqual(["newer"]);
  });

  it("FR-9: keeps matching residual episodes as leak material without using inactive episodes", () => {
    const episodes = [
      episode("active", "anger", "アカ", { intensity: 80 }),
      episode("residual", "sadness", "アカ", { intensity: 50, status: "residual" }),
      episode("ended", "anger", "アカ", { intensity: 100, status: "ended" })
    ];
    expect(selectEmotionWorkingSet(episodes, { targetLabels: ["アカ"] }).map(({ id }) => id)).toEqual(["active", "residual"]);
  });
});
