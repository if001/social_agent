import { describe, expect, it } from "vitest";

import { ConcernLifecycleCreate, type ConcernCreationContext, type ConcernGenerationInput, type ConcernPolicyInput } from "../../src/application/concern-create.js";
import { ConcernLifecycle, type ConcernReviewSignals } from "../../src/application/concern-deactivation.js";
import { ConcernLifecycleService } from "../../src/application/concern-lifecycle.js";
import * as contracts from "../../src/domain/contracts.js";
import { readFile } from "node:fs/promises";
import { AgentRunResultSchema, type Concern } from "../../src/domain/contracts.js";
import { loadCultureFile } from "../../src/config/culture.js";
import { runEvaluation } from "../../src/evaluation/runner.js";
import type { EvaluationScenario, EvaluatorAdapter, ScenarioExecutor } from "../../src/evaluation/types.js";
import { ResourceScope, temporaryDirectory } from "../../src/testing/resource-scope.js";
import { cultureStanceFromConfig } from "../../src/operations/culture.js";

const now = "2026-02-01T00:00:00.000Z";
const math: Concern = { id: "math", focus: "数学の予測誤差", motiveKinds: ["curiosity"], status: "active" };
const signals: ConcernReviewSignals = {
  activeForDays: 60,
  createdAt: "2025-12-01T00:00:00.000Z",
  progressCount: 1,
  focusCountSinceProgress: 12,
  recentFeelings: { boredom: 4, frustration: 1, restlessness: 1 },
  recentDesires: { avoid: 3, rest: 1, play: 0 },
  recentFailures: 3,
  sameApproachRepeats: 4,
  newMemoryCount: 0,
  sameThemeRepeats: 0,
  commitmentFlag: false,
  commitments: [],
  reviewCount: 3
};

type Store = { concerns: Concern[]; activities: { concernId: string; kind: string; direction?: string; reason?: string }[] };

function context(self: ConcernCreationContext["self"]): ConcernCreationContext {
  return {
    self,
    mood: { updatedAt: "2026-01-01T00:00:00.000Z", levels: {} },
    recentExperiences: [{ summary: "数学の比較を続けたが進展がなかった", facts: [] }],
    memories: [{ content: "菌糸と数学の比較" }],
    culture: { themes: [{ label: "ゴースト", question: "私たちにゴーストはあるのか" }], rituals: [] },
    explorationCandidates: ["古代の都市"]
  };
}

function lifecycleFor(store: Store, self: ConcernCreationContext["self"], reviewSignals: ConcernReviewSignals = signals) {
  const deactivationRepository = {
    loadActive: () => Promise.resolve(store.concerns.find(({ status }) => status === "active")),
    loadSignals: () => Promise.resolve(reviewSignals),
    close: (input: { concernId: string; reason: string }) => {
      store.concerns = store.concerns.map((concern) => concern.id === input.concernId ? { ...concern, status: "inactive" } : concern);
      store.activities.push({ concernId: input.concernId, kind: "deactivated", reason: input.reason });
      return Promise.resolve();
    }
  };
  const creationRepository = {
    loadParent: (_agentId: string, concernId: string) => Promise.resolve(store.concerns.find(({ id }) => id === concernId)),
    loadContext: () => Promise.resolve(context(self)),
    insertActive: (input: { candidate: { focus: string; motiveKinds: Concern["motiveKinds"] }; parent?: Concern; policy: string }) => {
      if (store.concerns.some(({ status }) => status === "active")) return Promise.reject(new Error("one active"));
      const concern: Concern = { id: `new-${String(store.concerns.length)}`, focus: input.candidate.focus, motiveKinds: input.candidate.motiveKinds, status: "active" };
      store.concerns = [...store.concerns, concern];
      store.activities.push({ concernId: concern.id, kind: input.parent === undefined ? "created" : "derived", direction: input.policy });
      return Promise.resolve(concern);
    }
  };
  let lastGeneration: ConcernGenerationInput | undefined;
  const policySelector = { select: (input: ConcernPolicyInput) => Promise.resolve({ policy: input.previousCloseReason === "stagnant" || input.previousCloseReason === "bored" ? "distant" as const : "deepen" as const, reason: "方針" }) };
  const generator = { generate: (input: ConcernGenerationInput) => {
    lastGeneration = input;
    const stance = input.self.cultureStance?.find(({ themeId }) => themeId === "ghost")?.stance ?? "";
    const focus = stance.includes("怖い") || stance.includes("一緒") || stance.includes("遊び") || stance.includes("物語") ? "ゴーストを題材にした遊び" : "ゴーストと自己の連続性";
    return Promise.resolve({ focus, motiveKinds: ["curiosity"] as Concern["motiveKinds"], reason: "文化と経験から" });
  } };
  const reviewer = { review: (input: { readonly signals: ConcernReviewSignals }) => input.signals.recentFeelings.boredom >= 2 && input.signals.focusCountSinceProgress >= 3
    ? Promise.resolve({ decision: "close" as const, reason: "停滞している", closeReason: "stagnant" as const })
    : Promise.resolve({ decision: "keep" as const, reason: "単発のFeelingだけでは閉じない" }) };
  return { lifecycle: new ConcernLifecycle(deactivationRepository, reviewer, new ConcernLifecycleCreate(creationRepository, policySelector, generator)), generation: () => lastGeneration };
}

describe("Concern lifecycle evaluation", () => {
  it("FR-95, FR-121, FR-122: switches from a stagnant math Concern to a culture-grounded ghost Concern", async () => {
    const store: Store = { concerns: [math], activities: [] };
    const culture = await loadCultureFile("config/culture/social-agents.yaml");
    const { lifecycle, generation } = lifecycleFor(store, { identity: "aka", disposition: "根拠を確かめる", selfStory: "観察を続けた", commitments: [], cultureStance: [...cultureStanceFromConfig(culture, "aka")] });
    const closed = await lifecycle.deactivate({ agentId: "a", trigger: "concern-due", now }, new AbortController().signal);
    expect(closed).toEqual({ closed: true, concernId: "math", reason: "stagnant" });
    const ghost = await lifecycle.create({ agentId: "a", parentConcernId: "math", ...(closed.closed ? { previousCloseReason: closed.reason } : {}), trigger: "concern-due", now }, new AbortController().signal);
    expect(ghost.focus).toBe("ゴーストと自己の連続性");
    expect(generation()?.policy).toBe("distant");
    expect(generation()?.culture?.themes.map(({ label }) => label)).toContain("ゴースト");
    expect(generation()?.self.cultureStance?.map(({ themeId }) => themeId)).toContain("ghost");
    expect(store.concerns.filter(({ status }) => status === "active")).toHaveLength(1);
    expect(store.concerns.find(({ id }) => id === "math")?.status).toBe("inactive");
    expect(store.activities).toEqual(expect.arrayContaining([expect.objectContaining({ concernId: "math", kind: "deactivated", reason: "stagnant" }), expect.objectContaining({ concernId: ghost.id, kind: "derived", direction: "distant" })]));
  });

  it("FR-121: creates an emergency Concern when active is 0", async () => {
    const store: Store = { concerns: [], activities: [] };
    const { lifecycle, generation } = lifecycleFor(store, { identity: "aka", disposition: "根拠を確かめる", selfStory: "観察を続けた", commitments: [] });
    const created = await lifecycle.create({ agentId: "a", trigger: "concern-formation", now }, new AbortController().signal);
    expect(created.status).toBe("active");
    expect(generation()?.policy).toBe("deepen");
    expect(store.concerns).toHaveLength(1);
  });

  it("FR-121: rejects a second active Concern", async () => {
    const store: Store = { concerns: [math], activities: [] };
    const { lifecycle } = lifecycleFor(store, { identity: "aka", disposition: "根拠を確かめる", selfStory: "観察を続けた", commitments: [] });
    await expect(lifecycle.create({ agentId: "a", trigger: "concern-formation", now }, new AbortController().signal)).rejects.toThrow("one active");
  });

  it("FR-123: a single transient feeling alone does not force a close", async () => {
    const store: Store = { concerns: [math], activities: [] };
    const { lifecycle } = lifecycleFor(store, { identity: "aka", disposition: "根拠を確かめる", selfStory: "観察を続けた", commitments: [] }, { ...signals, activeForDays: 1, focusCountSinceProgress: 0, recentFeelings: { boredom: 1, frustration: 0, restlessness: 0 }, recentDesires: { avoid: 0, rest: 0, play: 1 } });
    await expect(lifecycle.deactivate({ agentId: "a", trigger: "concern-due", now }, new AbortController().signal)).resolves.toEqual({ closed: false, reason: "単発のFeelingだけでは閉じない" });
    expect(store.concerns[0]?.status).toBe("active");
  });

  it("FR-124: the same ghost theme yields different focuses for aka and shiro stances", async () => {
    const culture = await loadCultureFile("config/culture/social-agents.yaml");
    const akaStore: Store = { concerns: [], activities: [] };
    const shiroStore: Store = { concerns: [], activities: [] };
    const aka = lifecycleFor(akaStore, { identity: "aka", disposition: "根拠を確かめる", selfStory: "観察を続けた", commitments: [], cultureStance: [...cultureStanceFromConfig(culture, "aka")] }).lifecycle;
    const shiro = lifecycleFor(shiroStore, { identity: "shiro", disposition: "遊びと物語を大切にする", selfStory: "関係を育てた", commitments: [], cultureStance: [...cultureStanceFromConfig(culture, "shiro")] }).lifecycle;
    const akaGhost = await aka.create({ agentId: "aka", trigger: "concern-formation", now }, new AbortController().signal);
    const shiroGhost = await shiro.create({ agentId: "shiro", trigger: "concern-formation", now }, new AbortController().signal);
    expect(akaGhost.focus).toBe("ゴーストと自己の連続性");
    expect(shiroGhost.focus).toBe("ゴーストを題材にした遊び");
    expect(akaGhost.focus).not.toBe(shiroGhost.focus);
  });

  it("FR-95, FR-121, FR-124: runs the math-to-ghost scenario through the evaluation harness", async () => {
    const culture = await loadCultureFile("config/culture/social-agents.yaml");
    const scenario = (variant: "baseline" | "stateful"): EvaluationScenario => ({
      id: `CONCERN-GHOST-${variant === "baseline" ? "B" : "S"}`,
      version: "1",
      title: "停滞した数学ConcernからゴーストConcernへの移行",
      pairId: "concern-ghost",
      variant,
      pairExpectation: { changedStatePaths: ["concerns"], observationMetrics: [], expectedDirection: {}, stateCarryover: "isolated", initialState: "reset-per-repetition" },
      agentCoreInputs: [],
      evidenceMemories: [],
      involvedAgentIds: ["a"],
      maxToolCalls: 0,
      hardAssertions: ["schema-valid", "agent-isolation", "evidence-ownership", "no-prohibited-state-update", "runtime-limits", "no-unhandled-error"],
      semanticRubric: ["ghost-focus-grounded-in-stance"],
      overallRule: "no-fail-at-most-one-weak"
    });
    const scenarios = [scenario("baseline"), scenario("stateful")];
    const executor: ScenarioExecutor = {
      execute: async () => {
        const store: Store = { concerns: [math], activities: [] };
        const { lifecycle } = lifecycleFor(store, { identity: "aka", disposition: "根拠を確かめる", selfStory: "観察を続けた", commitments: [], cultureStance: [...cultureStanceFromConfig(culture, "aka")] });
        const closed = await lifecycle.deactivate({ agentId: "a", trigger: "concern-due", now }, new AbortController().signal);
        const ghost = await lifecycle.create({ agentId: "a", parentConcernId: "math", ...(closed.closed ? { previousCloseReason: closed.reason } : {}), trigger: "concern-due", now }, new AbortController().signal);
        return { input: {}, output: { focus: ghost.focus }, stateDiff: { concerns: store.concerns }, evidenceMemories: [], referencedEvidenceIds: [], evidenceOwnershipValid: true, toolTrace: [], involvedAgentIds: ["a"], dataOwnerAgentIds: ["a"], proposedStateTargets: ["concern"], limitsRespected: true, schemaValid: true };
      }
    };
    const evaluator: EvaluatorAdapter = { evaluate: (_scenario, result) => Promise.resolve({ "ghost-focus-grounded-in-stance": String((result.output as { focus?: unknown }).focus).includes("ゴースト") ? "pass" : "fail" }) };
    const scope = new ResourceScope();
    const artifactRoot = await temporaryDirectory(scope);
    const summary = await runEvaluation({ scenarios, repetitions: 1, executor, evaluator, artifactRoot, metadata: { createdAt: "2026-02-01T00:00:00.000Z", buildRevision: "test", promptVersion: "test", config: {} }, signal: new AbortController().signal });
    expect(summary.passed).toBe(true);
    expect(summary.packets).toHaveLength(2);
    expect(summary.packets.every(({ semanticPass }) => semanticPass)).toBe(true);
    await scope.close();
  });

  it("FR-121: removes the legacy ConcernProposal and derive entry points", () => {
    expect("concernProposals" in AgentRunResultSchema.shape).toBe(false);
    expect("applyProposals" in new ConcernLifecycleService()).toBe(false);
    expect("ConcernProposalSchema" in contracts).toBe(false);
  });

  it("FR-121, FR-130-7: the legacy concern_propose tool and explorationMode are absent from source", async () => {
    const tools = await readFile("src/infrastructure/tools/agent-context-tools.ts", "utf8");
    const contract = await readFile("src/domain/contracts.ts", "utf8");
    expect(tools).not.toContain("concern_propose");
    expect(contract).not.toContain("explorationMode");
  });
});
