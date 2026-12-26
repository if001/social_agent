import { describe, expect, it, vi } from "vitest";

import { ConcernLifecycleCreate, concernFocusSubjectForUpdate, type ConcernCreationContext, type ConcernGenerationInput, type ConcernPolicyInput, type SeenArticleProvider } from "../../src/application/concern-create.js";
import type { Logger } from "../../src/observability/logger.js";
import { ConcernLifecycle } from "../../src/application/concern-deactivation.js";
import type { Concern } from "../../src/domain/contracts.js";

const context: ConcernCreationContext = {
  self: { character: "根拠を確かめる", values: "静かに育ててきた" },
  otherPersonModels: [],
  recentExperiences: [],
  memories: [{ content: "菌糸の比較を続けた" }],
  explorationCandidates: ["古代の都市"],
  backgroundExperiences: [{ content: "以前の研究で学んだこと" }],
  parentDetails: { closeReason: "stagnant", activities: [{ kind: "deactivated", reason: "停滞", occurredAt: "2026-01-01T00:00:00.000Z" }], evidenceMemories: [{ content: "親の根拠" }] },
  explorationCandidateDetails: [{ label: "古代の都市", description: "都市計画の具体例", source: "exploration-domains" }]
};
const parent: Concern = { id: "p1", focus: "菌糸ネットワーク", motiveKinds: ["curiosity"], status: "inactive" };

function setup(overrides: { readonly parent?: Concern; readonly policy?: "deepen" | "memory" | "saved-article" | "exploration-domain"; readonly focus?: string; readonly provider?: SeenArticleProvider; readonly logger?: Logger } = {}) {
  const insertActive = vi.fn((input: { readonly candidate: { readonly focus: string; readonly motiveKinds: Concern["motiveKinds"] }; readonly policy: string; readonly parent?: Concern }) => Promise.resolve({ id: "new", focus: input.candidate.focus, motiveKinds: input.candidate.motiveKinds, status: "active" as const }));
  const repository = {
    loadParent: vi.fn(() => Promise.resolve(overrides.parent)),
    loadContext: vi.fn(() => Promise.resolve(context)),
    insertActive
  };
  let policyInput: ConcernPolicyInput | undefined;
  let generationInput: ConcernGenerationInput | undefined;
  const policySelector = { select: vi.fn((input: ConcernPolicyInput) => { policyInput = input; return Promise.resolve({ policy: overrides.policy ?? "memory", reason: "方針" }); }) };
  const generator = { generate: vi.fn((input: ConcernGenerationInput) => { generationInput = input; return Promise.resolve({ focus: overrides.focus ?? "新しい対象", motiveKinds: ["curiosity"] as Concern["motiveKinds"], reason: "候補" }); }) };
  return { service: new ConcernLifecycleCreate(repository, policySelector, generator, overrides.provider, overrides.logger), insertActive, policySelector, generator, policyInput: () => policyInput, generationInput: () => generationInput };
}

describe("ConcernLifecycleCreate", () => {
  it("FR-121, FR-122, AC-40: selects the memory policy then generates from memory context", async () => {
    const { service, insertActive, policySelector, generator, generationInput } = setup();
    await expect(service.create({ agentId: "a", trigger: "concern-formation", experience: { summary: "菌糸の比較", facts: ["比較した"] }, now: "2026-02-01T00:00:00.000Z" }, new AbortController().signal)).resolves.toMatchObject({ id: "new", focus: "新しい対象" });
    expect(policySelector.select).toHaveBeenCalledTimes(1);
    expect(generator.generate).toHaveBeenCalledTimes(1);
    expect(generationInput()?.policy).toBe("memory");
    expect(generationInput()?.experience).toEqual({ summary: "菌糸の比較", facts: ["比較した"] });
    expect(generationInput()?.memories).toEqual(context.memories);
    expect(generationInput()?.recentExperiences).toEqual(context.recentExperiences);
    expect(generationInput()?.backgroundExperiences).toEqual(context.backgroundExperiences);
    expect(generationInput()).not.toHaveProperty("explorationCandidates");
    expect(generationInput()).not.toHaveProperty("parentDetails");
    expect(insertActive).toHaveBeenCalledWith({ agentId: "a", policy: "memory", candidate: { focus: "新しい対象", motiveKinds: ["curiosity"], reason: "候補" }, now: "2026-02-01T00:00:00.000Z" });
  });

  it("FR-122, AC-40: passes only common Context and the selected seed Context", async () => {
    const seedKeys = ["parent", "parentDetails", "memories", "recentExperiences", "backgroundExperiences", "seenArticle", "explorationCandidates", "explorationCandidateDetails"] as const;
    const cases = [
      { policy: "deepen" as const, parent, selected: ["parent", "parentDetails"] },
      { policy: "memory" as const, selected: ["memories", "recentExperiences", "backgroundExperiences"] },
      { policy: "saved-article" as const, selected: ["seenArticle"] },
      { policy: "exploration-domain" as const, selected: ["explorationCandidates", "explorationCandidateDetails"] }
    ];
    for (const testCase of cases) {
      const provider = testCase.policy === "saved-article" ? { select: vi.fn(() => Promise.resolve({ snapshotId: "snapshot-1", title: "保存記事", source: "https://example.test/article", fetchedAt: "2026-01-01T00:00:00.000Z", summary: "記事の要約" })) } : undefined;
      const { service, generationInput } = setup({ policy: testCase.policy, ...(testCase.parent === undefined ? {} : { parent: testCase.parent }), ...(provider === undefined ? {} : { provider }) });
      await service.create({ agentId: "a", ...(testCase.policy === "deepen" ? { parentConcernId: "p1" } : {}), trigger: "concern-formation", experience: { summary: "菌糸の比較", facts: ["比較した"] }, now: "2026-02-01T00:00:00.000Z" }, new AbortController().signal);
      const actual = new Set(Object.keys(generationInput() as Record<string, unknown>));
      for (const key of seedKeys) expect(actual.has(key)).toBe(testCase.selected.includes(key));
    }
  });

  it("FR-122: uses a parent and previousCloseReason for a deep policy", async () => {
    const { service, insertActive, policyInput, generationInput } = setup({ parent, policy: "deepen", focus: "菌糸の信号伝達" });
    await service.create({ agentId: "a", parentConcernId: "p1", previousCloseReason: "stagnant", trigger: "concern-due", now: "2026-02-01T00:00:00.000Z" }, new AbortController().signal);
    expect(policyInput()?.parent).toEqual(parent);
    expect(policyInput()?.previousCloseReason).toBe("stagnant");
    expect(generationInput()?.policy).toBe("deepen");
    expect(generationInput()?.parent).toEqual(parent);
    expect(generationInput()).not.toHaveProperty("memories");
    expect(generationInput()).not.toHaveProperty("explorationCandidates");
    expect(insertActive).toHaveBeenCalledWith(expect.objectContaining({ parent, policy: "deepen" }));
  });

  it("FR-122: allows the generated focus to differ from the policy", async () => {
    const { service, insertActive } = setup({ policy: "exploration-domain", focus: "無関係な具体対象" });
    await expect(service.create({ agentId: "a", trigger: "concern-formation", now: "2026-02-01T00:00:00.000Z" }, new AbortController().signal)).resolves.toMatchObject({ focus: "無関係な具体対象" });
    expect(insertActive).toHaveBeenCalledWith(expect.objectContaining({ policy: "exploration-domain" }));
  });

  it("FR-26: passes formationMemories into the creation context", async () => {
    const loadContext = vi.fn((_agentId: string, input: { readonly contextMemories?: readonly { readonly content: string }[] }) => Promise.resolve({ ...context, memories: [...(context.memories ?? []), ...(input.contextMemories ?? [])] }));
    const service = new ConcernLifecycleCreate({ loadParent: vi.fn(), loadContext, insertActive: vi.fn(() => Promise.resolve({ id: "new", focus: "具体対象", motiveKinds: ["curiosity"] as Concern["motiveKinds"], status: "active" as const })) }, { select: () => Promise.resolve({ policy: "memory", reason: "方針" }) }, { generate: () => Promise.resolve({ focus: "具体対象", motiveKinds: ["curiosity"], reason: "候補" }) });
    await service.create({ agentId: "a", trigger: "concern-formation", contextMemories: [{ content: "形成用Memory" }], now: "2026-02-01T00:00:00.000Z" }, new AbortController().signal);
    expect(loadContext).toHaveBeenCalledWith("a", expect.objectContaining({ contextMemories: [{ content: "形成用Memory" }] }), undefined);
  });

  it("FR-26, FR-131, AC-39: passes one saved article to the generator and records its snapshot", async () => {
    let selectedQuery = "";
    let selectedLimit = 0;
    const select = vi.fn((input: { readonly query: string; readonly limit: number }) => { selectedQuery = input.query; selectedLimit = input.limit; return Promise.resolve({ snapshotId: "snapshot-1", title: "保存記事", source: "https://example.test/article", fetchedAt: "2026-01-01T00:00:00.000Z", summary: "記事の要約" }); });
    const { service, insertActive, generationInput } = setup({ policy: "saved-article", provider: { select } });
    await service.create({ agentId: "a", trigger: "concern-formation", now: "2026-02-01T00:00:00.000Z" }, new AbortController().signal);
    expect(selectedQuery).toContain("静かに育ててきた");
    expect(selectedLimit).toBe(3);
    expect(generationInput()?.seenArticle).toEqual({ title: "保存記事", source: "https://example.test/article", fetchedAt: "2026-01-01T00:00:00.000Z", summary: "記事の要約" });
    expect(insertActive).toHaveBeenCalledWith(expect.objectContaining({ seenArticleSnapshotId: "snapshot-1" }));
  });

  it("FR-26, FR-131: does not select an article for deepen", async () => {
    const select = vi.fn(() => Promise.resolve(undefined));
    const { service, generationInput } = setup({ parent, policy: "deepen", provider: { select } });
    await service.create({ agentId: "a", parentConcernId: "p1", trigger: "concern-due", now: "2026-02-01T00:00:00.000Z" }, new AbortController().signal);
    expect(select).not.toHaveBeenCalled();
    expect(generationInput()?.seenArticle).toBeUndefined();
  });

  it("FR-131: does not use exploration candidates or memories as the saved-article query", async () => {
    let selectedQuery = "";
    const select = vi.fn((input: { readonly query: string; readonly limit: number }) => { selectedQuery = input.query; return Promise.resolve(undefined); });
    const { service } = setup({ policy: "saved-article", provider: { select } });
    await service.create({ agentId: "a", trigger: "concern-formation", now: "2026-02-01T00:00:00.000Z" }, new AbortController().signal);
    expect(selectedQuery).toContain("静かに育ててきた");
    expect(selectedQuery).not.toContain("古代の都市");
    expect(selectedQuery).not.toContain("菌糸の比較");
  });

  it("FR-28, FR-122: exploration-domain uses candidates and does not select an article", async () => {
    const select = vi.fn(() => Promise.resolve(undefined));
    const { service, generationInput } = setup({ policy: "exploration-domain", provider: { select } });
    await service.create({ agentId: "a", trigger: "concern-formation", now: "2026-02-01T00:00:00.000Z" }, new AbortController().signal);
    expect(select).not.toHaveBeenCalled();
    expect(generationInput()?.explorationCandidates).toEqual(["古代の都市"]);
    expect(generationInput()).not.toHaveProperty("memories");
    expect(generationInput()).not.toHaveProperty("seenArticle");
  });

  it("FR-122: rejects deepen without a parent", async () => {
    const { service, generator, insertActive } = setup({ policy: "deepen" });
    await expect(service.create({ agentId: "a", trigger: "concern-formation", now: "2026-02-01T00:00:00.000Z" }, new AbortController().signal)).rejects.toThrow("deepen requires a parent Concern");
    expect(generator.generate).not.toHaveBeenCalled();
    expect(insertActive).not.toHaveBeenCalled();
  });

  it("FR-26, FR-131: logs when no saved article is found", async () => {
    const log = vi.fn();
    const logger: Logger = { log, child: () => logger };
    const select = vi.fn(() => Promise.resolve(undefined));
    const { service, generator, insertActive } = setup({ policy: "saved-article", provider: { select }, logger });
    await expect(service.create({ agentId: "a", trigger: "concern-formation", now: "2026-02-01T00:00:00.000Z" }, new AbortController().signal)).resolves.toBeUndefined();
    expect(log).toHaveBeenCalledWith("info", "concern_article.not_found", expect.objectContaining({ agentId: "a", policy: "saved-article" }));
    expect(generator.generate).not.toHaveBeenCalled();
    expect(insertActive).not.toHaveBeenCalled();
  });

  it("FR-131: logs article selection failure and does not create", async () => {
    const log = vi.fn();
    const logger: Logger = { log, child: () => logger };
    const select = vi.fn(() => Promise.reject(new Error("archive unavailable")));
    const { service, generator, insertActive } = setup({ policy: "saved-article", provider: { select }, logger });
    await expect(service.create({ agentId: "a", trigger: "concern-formation", now: "2026-02-01T00:00:00.000Z" }, new AbortController().signal)).resolves.toBeUndefined();
    expect(log).toHaveBeenCalledWith("warn", "concern_article.selection_failed", expect.objectContaining({ agentId: "a", policy: "saved-article" }));
    expect(generator.generate).not.toHaveBeenCalled();
    expect(insertActive).not.toHaveBeenCalled();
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
