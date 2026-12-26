import { describe, expect, it } from "vitest";

import { ConcernLifecycleCreate, type ConcernCreationContext, type ConcernFocusContext, type ConcernGenerationInput, type ConcernPolicyInput } from "../../src/application/concern-create.js";
import { ConcernLifecycle, type ConcernReviewSignals } from "../../src/application/concern-deactivation.js";
import { ConcernLifecycleService } from "../../src/application/concern-lifecycle.js";
import * as contracts from "../../src/domain/contracts.js";
import { readFile } from "node:fs/promises";
import { AgentRunResultSchema, type Concern } from "../../src/domain/contracts.js";

const now = "2026-02-01T00:00:00.000Z";
const math: Concern = { id: "math", focus: "数学の予測誤差", motiveKinds: ["curiosity"], status: "active" };
const signals: ConcernReviewSignals = {
  keepReviewCount: 5
};

type Store = { concerns: Concern[]; activities: { concernId: string; kind: string; direction?: string; reason?: string }[] };

const lowProfile: ConcernFocusContext = { subjectId: "user-main", basicGaps: ["callName"], basicCoverage: 0.1, topicBreadth: 0.1, topicDepth: 0.1, personModelCoverage: 0.1, weights: { basic: 0.25, breadth: 0.25, depth: 0.25, personModel: 0.25 } };
const highProfile: ConcernFocusContext = { subjectId: "user-main", basicGaps: [], basicCoverage: 0.8, topicBreadth: 0.8, topicDepth: 0.8, personModelCoverage: 0.8, weights: { basic: 0, breadth: 0, depth: 0, personModel: 0 } };

function context(self: ConcernCreationContext["self"], focusContext: ConcernFocusContext = lowProfile): ConcernCreationContext {
  return {
    self,
    otherPersonModels: [],
    recentExperiences: [{ summary: "数学の比較を続けたが進展がなかった", facts: [] }],
    memories: [{ content: "菌糸と数学の比較" }],
    concernFocusContext: focusContext,
    explorationCandidates: ["古代の都市"]
  };
}

function lifecycleFor(store: Store, self: ConcernCreationContext["self"], reviewSignals: ConcernReviewSignals = signals, focusContext: ConcernFocusContext = lowProfile) {
  const deactivationRepository = {
    loadActive: () => Promise.resolve(store.concerns.find(({ status }) => status === "active")),
    loadSignals: () => Promise.resolve(reviewSignals),
    recordReview: (input: { concernId: string; decision: string; reason: string }) => {
      store.activities.push({ concernId: input.concernId, kind: "reviewed", direction: input.decision, reason: input.reason });
      return Promise.resolve();
    },
    close: (input: { concernId: string; reason: string }) => {
      store.concerns = store.concerns.map((concern) => concern.id === input.concernId ? { ...concern, status: "inactive" } : concern);
      store.activities.push({ concernId: input.concernId, kind: "deactivated", reason: input.reason });
      return Promise.resolve();
    },
    update: () => Promise.resolve()
  };
  const creationRepository = {
    loadParent: (_agentId: string, concernId: string) => Promise.resolve(store.concerns.find(({ id }) => id === concernId)),
    loadContext: () => Promise.resolve(context(self, focusContext)),
    insertActive: (input: { candidate: { focus: string; motiveKinds: Concern["motiveKinds"] }; parent?: Concern; policy: string }) => {
      if (store.concerns.some(({ status }) => status === "active")) return Promise.reject(new Error("one active"));
      const concern: Concern = { id: `new-${String(store.concerns.length)}`, focus: input.candidate.focus, motiveKinds: input.candidate.motiveKinds, status: "active" };
      store.concerns = [...store.concerns, concern];
      store.activities.push({ concernId: concern.id, kind: input.parent === undefined ? "created" : "derived", direction: input.policy });
      return Promise.resolve(concern);
    }
  };
  let lastGeneration: ConcernGenerationInput | undefined;
  const policySelector = { select: (input: ConcernPolicyInput) => Promise.resolve(input.previousCloseReason === "stagnant" || input.previousCloseReason === "bored" ? { policy: "exploration-domain" as const, reason: "方針" } : input.parent === undefined ? { policy: "memory" as const, reason: "方針" } : { policy: "deepen" as const, reason: "方針" }) };
  const generator = { generate: (input: ConcernGenerationInput) => {
    lastGeneration = input;
    return Promise.resolve({ focus: "古代の都市と自己の連続性", motiveKinds: ["curiosity"] as Concern["motiveKinds"], reason: "経験から" });
  } };
  const reviewer = { review: (input: { readonly signals: ConcernReviewSignals }) => input.signals.keepReviewCount >= 5
    ? Promise.resolve({ decision: "close" as const, reason: "同じConcernが5回以上keepされている", closeReason: "stagnant" as const })
    : Promise.resolve({ decision: "keep" as const, reason: "まだclose根拠がない" }) };
  return { lifecycle: new ConcernLifecycle(deactivationRepository, reviewer, new ConcernLifecycleCreate(creationRepository, policySelector, generator)), generation: () => lastGeneration };
}

describe("Concern lifecycle evaluation", () => {
  it("FR-95, FR-121, FR-122: switches from a stagnant Concern to a concrete derived Concern", async () => {
    const store: Store = { concerns: [math], activities: [] };
    const { lifecycle, generation } = lifecycleFor(store, { character: "根拠を確かめる", values: "観察を続けた" });
    const closed = await lifecycle.deactivate({ agentId: "a", trigger: "concern-due", now }, new AbortController().signal);
    expect(closed).toEqual({ closed: true, concernId: "math", reason: "stagnant" });
    const ghost = await lifecycle.create({ agentId: "a", parentConcernId: "math", ...(closed.closed ? { previousCloseReason: closed.reason } : {}), trigger: "concern-due", now }, new AbortController().signal);
    expect(ghost).toBeDefined();
    if (ghost === undefined) throw new Error("expected a created Concern");
    expect(ghost.focus).toBe("古代の都市と自己の連続性");
    expect(generation()?.policy).toBe("exploration-domain");
    expect(store.concerns.filter(({ status }) => status === "active")).toHaveLength(1);
    expect(store.concerns.find(({ id }) => id === "math")?.status).toBe("inactive");
    expect(store.activities).toEqual(expect.arrayContaining([expect.objectContaining({ concernId: "math", kind: "deactivated", reason: "stagnant" }), expect.objectContaining({ concernId: ghost.id, kind: "derived", direction: "exploration-domain" })]));
  });

  it("FR-121: creates an emergency Concern when active is 0", async () => {
    const store: Store = { concerns: [], activities: [] };
    const { lifecycle, generation } = lifecycleFor(store, { character: "根拠を確かめる", values: "観察を続けた" });
    const created = await lifecycle.create({ agentId: "a", trigger: "concern-formation", now }, new AbortController().signal);
    expect(created).toBeDefined();
    if (created === undefined) throw new Error("expected a created Concern");
    expect(created.status).toBe("active");
    expect(generation()?.policy).toBe("memory");
    expect(store.concerns).toHaveLength(1);
  });

  it("FR-121: rejects a second active Concern", async () => {
    const store: Store = { concerns: [math], activities: [] };
    const { lifecycle } = lifecycleFor(store, { character: "根拠を確かめる", values: "観察を続けた" });
    await expect(lifecycle.create({ agentId: "a", trigger: "concern-formation", now }, new AbortController().signal)).rejects.toThrow("one active");
  });

  it("FR-123: a single transient feeling alone does not force a close", async () => {
    const store: Store = { concerns: [math], activities: [] };
    const { lifecycle } = lifecycleFor(store, { character: "根拠を確かめる", values: "観察を続けた" }, { keepReviewCount: 1 });
    await expect(lifecycle.deactivate({ agentId: "a", trigger: "concern-due", now }, new AbortController().signal)).resolves.toEqual({ closed: false, reason: "まだclose根拠がない" });
    expect(store.concerns[0]?.status).toBe("active");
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

  it("NFR-12, FR-90, AC-37: profile changes do not force-change an active Concern", async () => {
    for (const focusContext of [lowProfile, highProfile]) {
      const store: Store = { concerns: [math], activities: [] };
      const { lifecycle } = lifecycleFor(store, { character: "根拠を確かめる", values: "観察を続けた" }, { keepReviewCount: 1 }, focusContext);
      await expect(lifecycle.create({ agentId: "a", trigger: "concern-formation", now }, new AbortController().signal)).rejects.toThrow("one active");
      expect(store.concerns).toEqual([math]);
      expect(store.activities).toEqual([]);
      await expect(lifecycle.deactivate({ agentId: "a", trigger: "concern-due", now }, new AbortController().signal)).resolves.toEqual({ closed: false, reason: "まだclose根拠がない" });
      expect(store.concerns).toEqual([math]);
    }
  });
});
