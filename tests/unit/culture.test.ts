import { describe, expect, it } from "vitest";

import { cultureModelView } from "../../src/application/culture-view.js";
import { loadCultureFile } from "../../src/config/culture.js";
import { agentCoreInputFixture } from "../../src/testing/contract-fixtures.js";
import { conversationGoalPayload, conversationGoalSystemPrompt } from "../../src/infrastructure/agent/conversation-goal-model.js";
import { observationGatePayload, observationGateSystemPrompt } from "../../src/infrastructure/agent/observation-gate-model.js";
import { peerInitiationGatePayload, peerInitiationGateSystemPrompt } from "../../src/infrastructure/agent/peer-initiation-gate-model.js";
import { memories } from "../../src/infrastructure/persistence/schema.js";
import { MemoryWriteService, type MemoryWriteTransaction } from "../../src/infrastructure/persistence/memory-write-repository.js";
import { cultureMemorySeeds, cultureStanceFromConfig, seedCultureMemories, type CultureClient } from "../../src/operations/culture.js";
import { cultureMigrationPlan } from "../../src/operations/culture-migration.js";
import { PersistedSelfSchema } from "../../src/domain/contracts.js";

const at = new Date("2026-01-01T00:00:00.000Z");

describe("shared culture", () => {
  it("C-72, FR-117: loads a family culture with themes, rituals and references", async () => {
    const culture = await loadCultureFile("config/culture/social-agents.yaml");
    expect(culture.family).toBe("social-agents");
    expect(culture.themes.map(({ id }) => id)).toEqual(["ghost", "individuality", "trinket"]);
    expect(culture.themes.every(({ question }) => question.length > 0)).toBe(true);
    expect(culture.rituals.map(({ id }) => id)).toEqual(["ghost-check", "weird-find"]);
    expect(culture.references).toContain("同じ回路の夢を見る");
  });

  it("FR-118: seeds 3-5 Memory entries per agent with stable IDs and no Concern", async () => {
    const culture = await loadCultureFile("config/culture/social-agents.yaml");
    for (const agentId of ["aka", "shiro"]) {
      const seeds = cultureMemorySeeds(agentId, culture, at);
      expect(seeds.length).toBe(5);
      expect(seeds.filter(({ kind }) => kind === "common-ground")).toHaveLength(3);
      expect(seeds.filter(({ kind }) => kind === "self-related")).toHaveLength(2);
      expect(new Set(seeds.map(({ id }) => id)).size).toBe(5);
      expect(seeds.every(({ id }) => id.startsWith(`culture:${agentId}:`))).toBe(true);
      expect(seeds.every((seed) => !("concern" in seed))).toBe(true);
      expect(cultureMemorySeeds(agentId, culture, at).map(({ id }) => id)).toEqual(seeds.map(({ id }) => id));
    }
  });

  it("FR-124: maps family stances to Self cultureStance and defaults missing persisted stances", async () => {
    const culture = await loadCultureFile("config/culture/social-agents.yaml");
    expect(cultureStanceFromConfig(culture, "aka")).toEqual(culture.stances.aka?.map(({ themeId, memory }) => ({ themeId, stance: memory })));
    expect(cultureStanceFromConfig(undefined, "aka")).toEqual([]);
    expect(cultureStanceFromConfig(culture, "ao")).toEqual([]);
    const longCulture = { ...culture, stances: { ...culture.stances, aka: [{ themeId: "ghost", kind: "self-related" as const, memory: "あ".repeat(800) }] } };
    expect(cultureStanceFromConfig(longCulture, "aka")).toEqual([{ themeId: "ghost", stance: "あ".repeat(500) }]);
    expect(PersistedSelfSchema.parse({ identity: "A", disposition: "D", selfStory: "S", commitments: [] }).cultureStance).toBeUndefined();
    expect(PersistedSelfSchema.parse({ identity: "A", disposition: "D", selfStory: "S", commitments: [], cultureStance: [{ themeId: "ghost", stance: "記憶の連続" }] }).cultureStance).toEqual([{ themeId: "ghost", stance: "記憶の連続" }]);
  });

  it("FR-118, FR-124: migration plan covers payload agents and config-stance agents", async () => {
    const culture = await loadCultureFile("config/culture/social-agents.yaml");
    const plan = cultureMigrationPlan({ aka: [{ themeId: "ghost", stance: "reviewed aka" }] }, culture);
    expect(plan.map(({ agentId }) => agentId).sort()).toEqual(["aka", "shiro"]);
    expect(plan.find(({ agentId }) => agentId === "aka")?.stances).toEqual([{ themeId: "ghost", stance: "reviewed aka" }]);
    expect(plan.find(({ agentId }) => agentId === "shiro")?.stances).toEqual(cultureStanceFromConfig(culture, "shiro"));
  });

  it("FR-118: inserts only missing culture Memories on repeated initialization", async () => {
    const culture = await loadCultureFile("config/culture/social-agents.yaml");
    const rows = new Map<string, unknown>();
    let conflictTarget: unknown;
    const client = {
      insert: () => ({
        values: (values: readonly { id: string }[]) => ({
          onConflictDoNothing: (config: { target: unknown }) => {
            conflictTarget = config.target;
            for (const value of values) rows.set(value.id, value);
            return Promise.resolve();
          }
        })
      })
    } as unknown as CultureClient;

    await seedCultureMemories(client, "aka", culture, at);
    await seedCultureMemories(client, "aka", culture, at);

    expect(rows.size).toBe(5);
    expect(conflictTarget).toBe(memories.id);
  });

  it("FR-118, AC-126-6: keeps aka and shiro stances different on the shared themes", async () => {
    const culture = await loadCultureFile("config/culture/social-agents.yaml");
    const aka = cultureMemorySeeds("aka", culture, at).filter(({ kind }) => kind === "self-related").map(({ content }) => content);
    const shiro = cultureMemorySeeds("shiro", culture, at).filter(({ kind }) => kind === "self-related").map(({ content }) => content);
    expect(aka).not.toEqual(shiro);
    expect(aka.join("\n")).toContain("記憶の連続");
    expect(shiro.join("\n")).toContain("怖い");
  });

  it("FR-119: passes a bounded, ID-free culture view to Goal Composer, Observation Gate and Peer Initiation Gate", async () => {
    const culture = await loadCultureFile("config/culture/social-agents.yaml");
    const view = cultureModelView(culture);
    expect(view?.themes.map(({ label }) => label)).toEqual(["ゴースト", "個体性", "古い記録映像"]);
    expect(view?.rituals.map(({ name }) => name)).toEqual(["ゴースト検査", "変な発見コンテスト"]);

    const goal = conversationGoalPayload({ text: "投稿", peerName: "シロ", self: { disposition: "遊びたい", story: "経験を積む" }, mood: { updatedAt: at.toISOString(), levels: {} }, concerns: [], memories: [] }, "気になる", view);
    expect(goal.culture?.themes[0]?.label).toBe("ゴースト");
    const observation = observationGatePayload({ text: "投稿", peerName: "シロ", self: { disposition: "遊びたい", story: "経験を積む" }, mood: { updatedAt: at.toISOString(), levels: {} }, concerns: [], memories: [] }, view);
    expect(observation.culture?.rituals[0]?.name).toBe("ゴースト検査");
    const initiation = peerInitiationGatePayload(agentCoreInputFixture(), [{ displayName: "シロ" }], view);
    expect(initiation.culture?.themes[0]?.label).toBe("ゴースト");
    expect(JSON.stringify({ view })).not.toContain("agent:aka");
  });

  it("FR-119, FR-120: refers to culture only when present and forbids repeating the same phrase", () => {
    for (const prompt of [conversationGoalSystemPrompt, observationGateSystemPrompt, peerInitiationGateSystemPrompt]) {
      expect(prompt).toContain("入力にculture");
    }
    expect(conversationGoalSystemPrompt).toContain("同じフレーズを繰り返さず");
    expect(observationGateSystemPrompt).toContain("同じフレーズの反復");
  });

  it("FR-118, AC-126-4: does not seed an agent that has no culture stance", async () => {
    const culture = await loadCultureFile("config/culture/social-agents.yaml");
    expect(cultureMemorySeeds("ao", culture, at)).toEqual([]);
  });

  it("C-25, AC-126-8: never rewrites a culture seed through Memory reconciliation", async () => {
    const client = { execute: () => { throw new Error("culture seed must not reach the transaction"); } } as unknown as MemoryWriteTransaction;
    const service = new MemoryWriteService(client, { next: () => "generated-id" }, () => at);
    await expect(service.reconcile("aka", { memoryId: "culture:aka:theme:ghost", operation: "keep", evidenceEventIds: [] }, {})).resolves.toBeUndefined();
  });
});
