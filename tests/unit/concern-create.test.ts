import { describe, expect, it, vi } from "vitest";

import { ConcernLifecycleCreate, type ConcernCreationContext, type ConcernGenerationInput, type ConcernPolicyInput } from "../../src/application/concern-create.js";
import type { Concern } from "../../src/domain/contracts.js";

const context: ConcernCreationContext = {
  self: { identity: "観察する個体", disposition: "根拠を確かめる", selfStory: "静かに育ててきた", commitments: [] },
  mood: { updatedAt: "2026-01-01T00:00:00.000Z", levels: {} },
  recentExperiences: [],
  memories: [{ content: "菌糸の比較を続けた" }],
  explorationCandidates: ["古代の都市"]
};
const parent: Concern = { id: "p1", focus: "菌糸ネットワーク", motiveKinds: ["curiosity"], status: "inactive" };

function setup(overrides: { readonly parent?: Concern; readonly policy?: "independent" | "deepen" | "bridge" | "distant"; readonly focus?: string } = {}) {
  const insertActive = vi.fn((input: { readonly candidate: { readonly focus: string; readonly motiveKinds: Concern["motiveKinds"] }; readonly policy: string; readonly parent?: Concern }) => Promise.resolve({ id: "new", focus: input.candidate.focus, motiveKinds: input.candidate.motiveKinds, status: "active" as const }));
  const repository = {
    loadParent: vi.fn(() => Promise.resolve(overrides.parent)),
    loadContext: vi.fn(() => Promise.resolve(context)),
    insertActive
  };
  let policyInput: ConcernPolicyInput | undefined;
  let generationInput: ConcernGenerationInput | undefined;
  const policySelector = { select: vi.fn((input: ConcernPolicyInput) => { policyInput = input; return Promise.resolve({ policy: overrides.policy ?? "independent", reason: "方針" }); }) };
  const generator = { generate: vi.fn((input: ConcernGenerationInput) => { generationInput = input; return Promise.resolve({ focus: overrides.focus ?? "新しい対象", motiveKinds: ["curiosity"] as Concern["motiveKinds"], reason: "候補" }); }) };
  return { service: new ConcernLifecycleCreate(repository, policySelector, generator), insertActive, policySelector, generator, policyInput: () => policyInput, generationInput: () => generationInput };
}

describe("ConcernLifecycleCreate", () => {
  it("FR-121, FR-122: selects policy then generates independently and records the policy direction", async () => {
    const { service, insertActive, policySelector, generator, generationInput } = setup();
    await expect(service.create({ agentId: "a", trigger: "concern-formation", experience: { summary: "菌糸の比較", facts: ["比較した"] }, now: "2026-02-01T00:00:00.000Z" }, new AbortController().signal)).resolves.toMatchObject({ id: "new", focus: "新しい対象" });
    expect(policySelector.select).toHaveBeenCalledTimes(1);
    expect(generator.generate).toHaveBeenCalledTimes(1);
    expect(generationInput()?.policy).toBe("independent");
    expect(generationInput()?.experience).toEqual({ summary: "菌糸の比較", facts: ["比較した"] });
    expect(insertActive).toHaveBeenCalledWith({ agentId: "a", policy: "independent", candidate: { focus: "新しい対象", motiveKinds: ["curiosity"], reason: "候補" }, now: "2026-02-01T00:00:00.000Z" });
  });

  it("FR-122: uses a parent and previousCloseReason for a deep policy", async () => {
    const { service, insertActive, policyInput, generationInput } = setup({ parent, policy: "deepen", focus: "菌糸の信号伝達" });
    await service.create({ agentId: "a", parentConcernId: "p1", previousCloseReason: "stagnant", trigger: "concern-due", now: "2026-02-01T00:00:00.000Z" }, new AbortController().signal);
    expect(policyInput()?.parent).toEqual(parent);
    expect(policyInput()?.previousCloseReason).toBe("stagnant");
    expect(generationInput()?.policy).toBe("deepen");
    expect(insertActive).toHaveBeenCalledWith(expect.objectContaining({ parent, policy: "deepen" }));
  });

  it("FR-122: allows the generated focus to differ from the policy", async () => {
    const { service, insertActive } = setup({ parent, policy: "distant", focus: "無関係な具体対象" });
    await expect(service.create({ agentId: "a", parentConcernId: "p1", trigger: "concern-due", now: "2026-02-01T00:00:00.000Z" }, new AbortController().signal)).resolves.toMatchObject({ focus: "無関係な具体対象" });
    expect(insertActive).toHaveBeenCalledWith(expect.objectContaining({ policy: "distant" }));
  });

  it("FR-26: passes formationMemories into the creation context", async () => {
    const loadContext = vi.fn((_agentId: string, input: { readonly contextMemories?: readonly { readonly content: string }[] }) => Promise.resolve({ ...context, memories: [...context.memories, ...(input.contextMemories ?? [])] }));
    const service = new ConcernLifecycleCreate({ loadParent: vi.fn(), loadContext, insertActive: vi.fn(() => Promise.resolve({ id: "new", focus: "具体対象", motiveKinds: ["curiosity"] as Concern["motiveKinds"], status: "active" as const })) }, { select: () => Promise.resolve({ policy: "independent", reason: "方針" }) }, { generate: (input) => Promise.resolve({ focus: "具体対象", motiveKinds: ["curiosity"], reason: "候補" }) });
    await service.create({ agentId: "a", trigger: "concern-formation", contextMemories: [{ content: "形成用Memory" }], now: "2026-02-01T00:00:00.000Z" }, new AbortController().signal);
    expect(loadContext).toHaveBeenCalledWith("a", expect.objectContaining({ contextMemories: [{ content: "形成用Memory" }] }), undefined);
  });

  it("FR-121: fails when the requested parent does not exist", async () => {
    const { service, insertActive } = setup();
    await expect(service.create({ agentId: "a", parentConcernId: "missing", trigger: "concern-due", now: "2026-02-01T00:00:00.000Z" }, new AbortController().signal)).rejects.toThrow("Parent Concern was not found");
    expect(insertActive).not.toHaveBeenCalled();
  });

  it("FR-122: does not insert when policy selection fails", async () => {
    const { service, insertActive } = setup();
    (service as unknown as { policySelector: { select: () => Promise<never> } }).policySelector.select = () => Promise.reject(new Error("policy failed"));
    await expect(service.create({ agentId: "a", trigger: "post-event", now: "2026-02-01T00:00:00.000Z" }, new AbortController().signal)).rejects.toThrow("policy failed");
    expect(insertActive).not.toHaveBeenCalled();
  });
});
