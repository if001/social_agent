import { describe, expect, it, vi } from "vitest";

import { ConcernLifecycleCreate, concernFocusSubjectForUpdate, type ConcernCreationContext, type ConcernGenerationInput, type ConcernPolicyInput, type SeenArticleProvider } from "../../src/application/concern-create.js";
import type { Logger } from "../../src/observability/logger.js";
import { ConcernLifecycle } from "../../src/application/concern-deactivation.js";
import type { Concern } from "../../src/domain/contracts.js";

const context: ConcernCreationContext = {
  self: { character: "根拠を確かめる", values: "静かに育ててきた", commitments: [] },
  otherPersonModels: [],
  mood: { updatedAt: "2026-01-01T00:00:00.000Z", levels: {} },
  recentExperiences: [],
  memories: [{ content: "菌糸の比較を続けた" }],
  explorationCandidates: ["古代の都市"]
};
const parent: Concern = { id: "p1", focus: "菌糸ネットワーク", motiveKinds: ["curiosity"], status: "inactive" };

function setup(overrides: { readonly parent?: Concern; readonly policy?: "independent" | "deepen" | "bridge" | "distant"; readonly focus?: string; readonly provider?: SeenArticleProvider; readonly random?: () => number; readonly logger?: Logger } = {}) {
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
  return { service: new ConcernLifecycleCreate(repository, policySelector, generator, overrides.provider, overrides.random, overrides.logger), insertActive, policySelector, generator, policyInput: () => policyInput, generationInput: () => generationInput };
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
    const service = new ConcernLifecycleCreate({ loadParent: vi.fn(), loadContext, insertActive: vi.fn(() => Promise.resolve({ id: "new", focus: "具体対象", motiveKinds: ["curiosity"] as Concern["motiveKinds"], status: "active" as const })) }, { select: () => Promise.resolve({ policy: "independent", reason: "方針" }) }, { generate: () => Promise.resolve({ focus: "具体対象", motiveKinds: ["curiosity"], reason: "候補" }) });
    await service.create({ agentId: "a", trigger: "concern-formation", contextMemories: [{ content: "形成用Memory" }], now: "2026-02-01T00:00:00.000Z" }, new AbortController().signal);
    expect(loadContext).toHaveBeenCalledWith("a", expect.objectContaining({ contextMemories: [{ content: "形成用Memory" }] }), undefined);
  });

  it("FR-26: passes one saved article to the generator and records its snapshot", async () => {
    let selectedQuery = "";
    let selectedLimit = 0;
    const select = vi.fn((input: { readonly query: string; readonly limit: number }) => { selectedQuery = input.query; selectedLimit = input.limit; return Promise.resolve({ snapshotId: "snapshot-1", title: "保存記事", source: "https://example.test/article", fetchedAt: "2026-01-01T00:00:00.000Z", summary: "記事の要約" }); });
    const { service, insertActive, generationInput } = setup({ provider: { select } });
    await service.create({ agentId: "a", trigger: "concern-formation", now: "2026-02-01T00:00:00.000Z" }, new AbortController().signal);
    expect(selectedQuery).toContain("静かに育ててきた");
    expect(selectedLimit).toBe(3);
    expect(generationInput()?.seenArticle).toEqual({ title: "保存記事", source: "https://example.test/article", fetchedAt: "2026-01-01T00:00:00.000Z", summary: "記事の要約" });
    expect(insertActive).toHaveBeenCalledWith(expect.objectContaining({ seenArticleSnapshotId: "snapshot-1" }));
  });

  it("FR-26: does not select an article for deepen", async () => {
    const select = vi.fn(() => Promise.resolve(undefined));
    const { service, generationInput } = setup({ parent, policy: "deepen", provider: { select } });
    await service.create({ agentId: "a", parentConcernId: "p1", trigger: "concern-due", now: "2026-02-01T00:00:00.000Z" }, new AbortController().signal);
    expect(select).not.toHaveBeenCalled();
    expect(generationInput()?.seenArticle).toBeUndefined();
  });

  it("FR-28: uses parent and exploration candidates as the bridge query", async () => {
    let selectedQuery = "";
    let selectedLimit = 0;
    const select = vi.fn((input: { readonly query: string; readonly limit: number }) => { selectedQuery = input.query; selectedLimit = input.limit; return Promise.resolve(undefined); });
    const { service } = setup({ parent, policy: "bridge", provider: { select } });
    await service.create({ agentId: "a", parentConcernId: "p1", trigger: "concern-due", now: "2026-02-01T00:00:00.000Z" }, new AbortController().signal);
    expect(selectedQuery).toContain("菌糸ネットワーク 古代の都市");
    expect(selectedLimit).toBe(3);
  });

  it("FR-28: uses a random exploration candidate for distant", async () => {
    const select = vi.fn(() => Promise.resolve(undefined));
    const { service } = setup({ parent, policy: "distant", provider: { select }, random: () => 0 });
    await service.create({ agentId: "a", parentConcernId: "p1", trigger: "concern-due", now: "2026-02-01T00:00:00.000Z" }, new AbortController().signal);
    expect(select).toHaveBeenCalledWith({ query: "古代の都市", limit: 3 }, expect.any(AbortSignal));
  });

  it("FR-26: does not select an article for independent when a parent exists", async () => {
    const select = vi.fn(() => Promise.resolve(undefined));
    const { service } = setup({ parent, policy: "independent", provider: { select } });
    await service.create({ agentId: "a", parentConcernId: "p1", trigger: "concern-due", now: "2026-02-01T00:00:00.000Z" }, new AbortController().signal);
    expect(select).not.toHaveBeenCalled();
  });

  it("FR-26: logs when no saved article is found", async () => {
    const log = vi.fn();
    const logger: Logger = { log, child: () => logger };
    const select = vi.fn(() => Promise.resolve(undefined));
    const { service } = setup({ provider: { select }, logger });
    await service.create({ agentId: "a", trigger: "concern-formation", now: "2026-02-01T00:00:00.000Z" }, new AbortController().signal);
    expect(log).toHaveBeenCalledWith("info", "concern_article.not_found", expect.objectContaining({ agentId: "a", policy: "independent" }));
  });

  it("FR-26: logs article selection failure and continues", async () => {
    const log = vi.fn();
    const logger: Logger = { log, child: () => logger };
    const select = vi.fn(() => Promise.reject(new Error("archive unavailable")));
    const { service } = setup({ provider: { select }, logger });
    await service.create({ agentId: "a", trigger: "concern-formation", now: "2026-02-01T00:00:00.000Z" }, new AbortController().signal);
    expect(log).toHaveBeenCalledWith("warn", "concern_article.selection_failed", expect.objectContaining({ agentId: "a", policy: "independent" }));
  });

  it("FR-26: continues generation when article selection fails", async () => {
    const select = vi.fn(() => Promise.reject(new Error("archive unavailable")));
    const { service, insertActive } = setup({ provider: { select } });
    await expect(service.create({ agentId: "a", trigger: "concern-formation", now: "2026-02-01T00:00:00.000Z" }, new AbortController().signal)).resolves.toMatchObject({ id: "new" });
    expect(insertActive).toHaveBeenCalled();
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

  it("FR-90, FR-97: forwards the knowing profile to the Concern focus-update generator", async () => {
    let received: unknown;
    const lifecycle = new ConcernLifecycle({} as never, {} as never, undefined, { generate: (input) => { received = input; return Promise.resolve({ focus: "更新後のfocus", motiveKinds: ["curiosity"] }); } });
    await lifecycle.generateUpdate({ agentId: "a", concern: parent, intent: "refine", reason: "経験を反映", now: "2026-02-01T00:00:00.000Z", concernFocusContext: { subjectId: "user-main", basicGaps: [], basicCoverage: 0.1, topicBreadth: 0.2, topicDepth: 0.3, personModelCoverage: 0.4, weights: { basic: 0.6, breadth: 0.533333, depth: 0.466667, personModel: 0.4 } } }, new AbortController().signal);
    expect(received).toMatchObject({ concernFocusContext: { subjectId: "user-main", basicCoverage: 0.1, topicBreadth: 0.2, topicDepth: 0.3, personModelCoverage: 0.4 } });
  });

  it("FR-97: selects a deterministic focus-update subject", () => {
    expect(concernFocusSubjectForUpdate([{ subjectId: "zeta" }, { subjectId: "user-main" }, { subjectId: "alpha" }])).toBe("user-main");
    expect(concernFocusSubjectForUpdate([{ subjectId: "zeta" }, { subjectId: "alpha" }])).toBe("alpha");
    expect(concernFocusSubjectForUpdate([])).toBe("user-main");
  });
});
