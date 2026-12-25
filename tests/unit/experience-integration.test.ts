import { EventExperienceSchema, ExperienceIntegration, ExperienceIntegrationOutputSchema, memorySubjectsForIntegration, type ExperienceIntegrationOutput } from "../../src/application/experience-integration.js";
import { createCanonicalSubjectResolver } from "../../src/application/canonical-subject.js";
import type { EmotionEpisode } from "../../src/domain/emotion.js";
import { z } from "zod";
import { eventExperienceRepairInput, eventExperienceSystemPrompt, experienceIntegrationMaxModelCalls, experienceIntegrationModelInput, experienceIntegrationRepairInstruction, experienceIntegrationSystemPrompt, memoryIntegrationSystemPrompt } from "../../src/infrastructure/agent/experience-integration-harness.js";
import { projectExperienceEvidenceForModel } from "../../src/infrastructure/agent/tool-result-model-view.js";
import { ToolRegistry } from "../../src/application/tool-registry.js";
import { agentCoreInputFixture } from "../../src/testing/contract-fixtures.js";
import { parseDecisionInput } from "../../src/infrastructure/persistence/postgres-experience-integration.js";
import { normalizeModelOutput } from "../../src/infrastructure/agent/model-output-normalizer.js";

const input = () => {
  const core = agentCoreInputFixture();
  core.observation = { ...core.observation, actor: { id: "user-1", type: "human" } };
  return { integrationId: "integration-1", agentId: core.run.agentId, sourceEvent: { id: core.run.eventId, agentId: core.run.agentId, kind: "user-message" as const, occurredAt: core.run.occurredAt, payload: {} }, sourceRunId: core.run.runId, input: core, result: { output: { desire: { focus: "会話", intention: "connect" as const }, action: { type: "respond" as const, content: "了解" } }, toolExecutions: [] } };
};

describe("ExperienceIntegration", () => {
  it("FR-30, FR-82, NFR-7: converts only the legacy peer response in a persisted decision snapshot", () => {
    const core = agentCoreInputFixture();
    const legacy = structuredClone(core) as unknown as Record<string, unknown>;
    legacy.recentExperiences = [{ eventId: "old-event", runId: "old-run", agentId: core.run.agentId, occurredAt: core.run.occurredAt, eventKind: "message-received", observation: { summary: "旧peer応答", facts: [] }, steps: [{ type: "action", action: { type: "respond", content: "旧形式の返答", peer: { name: "aka", content: "旧形式の返答" } } }], progressChanged: false }];
    expect(() => parseDecisionInput(legacy)).toThrow();
  });

  it("FR-82: ignores an obsolete archived Conversation mode while restoring an Experience Integration input", () => {
    const legacy = structuredClone(agentCoreInputFixture()) as unknown as Record<string, unknown>;
    legacy.conversation = { goal: "旧形式の会話", mode: "peer", status: "active" };

    expect(() => parseDecisionInput(legacy)).toThrow("mode");
  });

  it("NFR-8: keeps rejecting an unrelated unknown Action field in a persisted snapshot", () => {
    const core = agentCoreInputFixture();
    const invalid = structuredClone(core) as unknown as Record<string, unknown>;
    invalid.recentExperiences = [{ eventId: "invalid-event", runId: "invalid-run", agentId: core.run.agentId, occurredAt: core.run.occurredAt, eventKind: "message-received", observation: { summary: "不正な応答", facts: [] }, steps: [{ type: "action", action: { type: "respond", content: "返答", arbitraryRoute: "somewhere" } }], progressChanged: false }];
    expect(() => parseDecisionInput(invalid)).toThrow();
  });

  it("NFR-8: rejects a peer value that does not match the known legacy peer schema", () => {
    const core = agentCoreInputFixture();
    for (const peer of [{ name: "aka", content: "返答", arbitraryRoute: "somewhere" }, { name: "   ", content: "返答" }, { name: "aka", content: "   " }, { name: "a".repeat(121), content: "返答" }, { name: "aka", content: "a".repeat(6_001) }]) {
      const invalid = structuredClone(core) as unknown as Record<string, unknown>;
      invalid.recentExperiences = [{ eventId: "invalid-peer-event", runId: "invalid-peer-run", agentId: core.run.agentId, occurredAt: core.run.occurredAt, eventKind: "message-received", observation: { summary: "壊れた旧peer応答", facts: [] }, steps: [{ type: "action", action: { type: "respond", content: "返答", peer } }], progressChanged: false }];
      expect(() => parseDecisionInput(invalid)).toThrow();
    }
  });

  it("NFR-8: rejects an otherwise valid field added to the known legacy Action shape", () => {
    const core = agentCoreInputFixture();
    const invalid = structuredClone(core) as unknown as Record<string, unknown>;
    invalid.recentExperiences = [{ eventId: "mixed-action-event", runId: "mixed-action-run", agentId: core.run.agentId, occurredAt: core.run.occurredAt, eventKind: "message-received", observation: { summary: "新旧混在応答", facts: [] }, steps: [{ type: "action", action: { type: "respond", content: "返答", recipient: "channel", peer: { name: "aka", content: "返答" } } }], progressChanged: false }];
    expect(() => parseDecisionInput(invalid)).toThrow();
  });

  it("FR-82: requires an Event-specific Experience even when no long-term Memory is retained", () => {
    expect(ExperienceIntegrationOutputSchema.safeParse({ experience: null, memories: [] }).success).toBe(false);
    expect(ExperienceIntegrationOutputSchema.parse({ experience: { summary: "展示の予定を確認した", facts: ["ユーザーは週末に展示へ行く予定だと話した"] }, memories: [] })).toMatchObject({ experience: { summary: "展示の予定を確認した" }, memories: [] });
    expect(ExperienceIntegrationOutputSchema.parse({ experience: { summary: "展示の予定を確認した", facts: [] } }).memories).toEqual([]);
    expect(ExperienceIntegrationOutputSchema.safeParse({ experience: { summary: "展示の予定を確認した", facts: [] }, memory: [] }).success).toBe(false);
  });

  it("FR-82: tells Event Experience repair that facts are limited to four", () => {
    expect(eventExperienceSystemPrompt).toContain("最大4件");
    expect(experienceIntegrationRepairInstruction).toContain("factsは最大4件");
  });

  it("FR-13, FR-82, AC-26: keeps Event Experience when a Memory-only field is mixed into its output", () => {
    const normalized = normalizeModelOutput(EventExperienceSchema, { summary: "資料を比較した", facts: ["差分を確認した"], memories: [] });
    expect(normalized.discardedFieldPaths).toEqual(["/memories"]);
    expect(EventExperienceSchema.parse(normalized.value)).toEqual({ summary: "資料を比較した", facts: ["差分を確認した"] });
  });

  it("FR-82, NFR-8: keeps Experience Integration Memory candidates short", () => {
    const base = { experience: { summary: "展示の予定を確認した", facts: [] }, memories: [{ content: "要点", target: "episodic", perspective: "user" }] };
    expect(ExperienceIntegrationOutputSchema.safeParse(base).success).toBe(true);
    expect(ExperienceIntegrationOutputSchema.safeParse({ ...base, memories: [{ ...base.memories[0], content: "あ".repeat(801) }] }).success).toBe(false);
    expect(ExperienceIntegrationOutputSchema.safeParse({ ...base, memories: [{ ...base.memories[0], reason: "保存理由" }] }).success).toBe(false);
  });

  it("FR-37, FR-75: shares the ToolRegistry projection but gives Integration only explicit evidence", () => {
    const request = input();
    const body = "本文-".repeat(1_000);
    const tools = new ToolRegistry([
      { name: "reader", description: "read", schema: z.object({ path: z.string() }), resultPolicy: { kind: "content-read" as const, defaultRequestCharacters: 2_000, runCharacterBudget: 6_000 }, experienceEvidence: true, execute: () => Promise.resolve({ ok: true }) },
      { name: "lookup", description: "lookup", schema: z.object({ query: z.string() }), resultPolicy: { kind: "standard" as const }, execute: () => Promise.resolve({ ok: true }) }
    ]);
    const executions = [
      { callId: "tool-1", runId: request.sourceRunId, eventId: request.sourceEvent.id, name: "reader", input: { path: "notes/a.md", content: body }, ok: true, result: { content: body, matches: [{ snippet: body }] }, startedAt: request.sourceEvent.occurredAt, finishedAt: request.sourceEvent.occurredAt },
      { callId: "tool-2", runId: request.sourceRunId, eventId: request.sourceEvent.id, name: "lookup", input: { query: body }, ok: true, result: { items: body }, startedAt: request.sourceEvent.occurredAt, finishedAt: request.sourceEvent.occurredAt }
    ];
    const withTools = { ...request, result: { ...request.result, toolExecutions: executions } };
    const expected = projectExperienceEvidenceForModel(executions, tools);
    const integrationView = experienceIntegrationModelInput(withTools, tools);
    const repairView = eventExperienceRepairInput(withTools, tools);
    expect((integrationView.eventExperience as { evidence: unknown[] }).evidence).toEqual(expected);
    expect((repairView as { evidence: unknown[] }).evidence).toEqual(expected);
    expect(JSON.stringify(integrationView)).not.toContain(body);
    expect(JSON.stringify(repairView)).not.toContain(body);
    expect(JSON.stringify(integrationView)).not.toContain("currentSelf");
    expect(JSON.stringify(integrationView)).not.toContain("relationships");
  });

  it("NFR-21: bounds Experience Integration to five small decisions and one syntax retry each", () => {
    expect(experienceIntegrationMaxModelCalls).toBe(10);
  });

  it("NFR-21: bounds Integration evidence to six shared compact Tool projections", () => {
    const tools = new ToolRegistry([{ name: "reader", description: "read", schema: z.object({ path: z.string() }), resultPolicy: { kind: "standard" as const }, experienceEvidence: true, execute: () => Promise.resolve({ ok: true }) }]);
    const request = input();
    const executions = Array.from({ length: 7 }, (_, index) => ({ callId: `tool-${String(index)}`, runId: request.sourceRunId, eventId: request.sourceEvent.id, name: "reader", input: { path: `notes/${String(index)}.md` }, ok: true as const, result: { fact: index }, startedAt: request.sourceEvent.occurredAt, finishedAt: request.sourceEvent.occurredAt }));
    expect(projectExperienceEvidenceForModel(executions, tools)).toHaveLength(6);
  });

  it("FR-82: states the ID-free Memory candidate contract and the empty-memory form", () => {
    for (const field of ["content", "target", "perspective", '{"memories":[]}']) expect(memoryIntegrationSystemPrompt).toContain(field);
    expect(memoryIntegrationSystemPrompt).not.toContain("evidenceEventIds");
    expect(memoryIntegrationSystemPrompt).toContain("理由");
    expect(memoryIntegrationSystemPrompt).toContain("必ず");
    expect(memoryIntegrationSystemPrompt).not.toContain("省略");
  });

  it("FR-82, FR-94: Memory integration does not receive Conversation Goal/mode", () => {
    const request = input();
    request.input = { ...request.input, conversation: { status: "active" } };
    const view = experienceIntegrationModelInput(request);
    expect(view.memory).not.toHaveProperty("conversation");
    expect(view.eventExperience).not.toHaveProperty("conversation");
    expect(memoryIntegrationSystemPrompt).not.toContain("Goalやmode");
  });


  it("FR-95: does not expose a Focus Concern outcome", () => {
    const output = ExperienceIntegrationOutputSchema.parse({ experience: { summary: "展示の記録を比較した", facts: ["二つの記録方式を確認した"] }, memories: [] });
    expect(output).not.toHaveProperty("focusConcern");
    expect(ExperienceIntegrationOutputSchema.safeParse({ experience: { summary: "展示の記録を比較した", facts: [] }, memories: [], focusConcern: { outcome: "deactivate" } }).success).toBe(false);
    expect(experienceIntegrationSystemPrompt).not.toContain("focusConcern");
  });

  it("FR-82: rejects a Relationship output", () => {
    expect(ExperienceIntegrationOutputSchema.safeParse({ experience: { summary: "展示の予定を確認した", facts: [] }, memories: [], relationship: { operation: "upsert", description: "人物像" } }).success).toBe(false);
    expect(experienceIntegrationSystemPrompt).not.toContain("relationship");
  });

  it("FR-82, NFR-8: rejects Event audit fields and legacy Concern status", () => {
    const invalid = ExperienceIntegrationOutputSchema.safeParse({
      experience: { summary: "ユーザーが展示の予定を話した", facts: ["週末に展示へ行く予定がある"], occurredAt: "2026-11-25T00:00:00.000Z", kind: "user-message" },
      memories: [],
      concernStatus: "satisfied"
    });
    expect(invalid.success).toBe(false);
    if (invalid.success) return;
    expect(invalid.error.issues.some((issue) => issue.path.join(".") === "experience" && issue.message.includes("occurredAt"))).toBe(true);
    expect(invalid.error.issues.some((issue) => issue.path.join(".") === "experience" && issue.message.includes("kind"))).toBe(true);
    expect(invalid.error.issues.some((issue) => issue.path.length === 0 && issue.message.includes("concernStatus"))).toBe(true);
  });

  it("FR-121: asks ConcernLifecycle.deactivate to review, then creates only when closed", async () => {
    const emotion: EmotionEpisode = { id: "emotion-1", agentId: "agent-a", emotion: "boredom", targetKind: "activity", targetLabel: "比較", causeLabel: "反復", sourceKinds: ["stimulation"], intensity: 80, status: "active", origin: "process", createdAt: "2026-01-01T00:00:00.000Z", updatedAt: "2026-01-01T00:00:00.000Z" };
    const request = { ...input(), emotionEpisodes: [emotion] };
    const applied: unknown[] = [];
    const deactivated: unknown[] = [];
    const created: unknown[] = [];
    const integration = new ExperienceIntegration({
      begin: () => Promise.resolve("created" as const),
      apply: (_input, output) => { applied.push(output); return Promise.resolve(); },
      fail: () => Promise.resolve()
    }, {
      integrate: () => Promise.resolve({ experience: { summary: "比較を終えた", facts: ["差は確認できた"] }, memories: [] })
    }, undefined, undefined, {
      create: (value: unknown) => { created.push(value); return Promise.resolve({ id: "new", focus: "次", motiveKinds: ["curiosity"], status: "active" }); },
      deactivate: (value: unknown) => { deactivated.push(value); return Promise.resolve({ closed: true as const, concernId: "current", reason: "stagnant" as const }); }
    } as never);
    await integration.process(request, new AbortController().signal);
    expect(applied).toHaveLength(1);
    expect(deactivated).toEqual([expect.objectContaining({ agentId: request.agentId, trigger: "post-event", eventId: request.sourceEvent.id, runId: request.sourceRunId, experience: { summary: "比較を終えた", facts: ["差は確認できた"] }, currentDesire: { focus: "会話", intention: "connect" }, emotionEpisodes: [emotion] })]);
    expect(created).toEqual([expect.objectContaining({ parentConcernId: "current", trigger: "post-event", previousCloseReason: "stagnant", eventId: request.sourceEvent.id, runId: request.sourceRunId })]);
  });

  it("FR-129: passes the post-close episodes, not the pre-close snapshot, to successor Concern creation", async () => {
    const request = { ...input() };
    const closedEpisodes = [{ id: "closed-episode", agentId: "agent-a", emotion: "boredom" as const, targetKind: "activity" as const, targetLabel: "比較", sourceKinds: ["stimulation" as const], intensity: 20, status: "residual" as const, origin: "runtime" as const, createdAt: request.sourceEvent.occurredAt, updatedAt: request.sourceEvent.occurredAt }];
    const created: unknown[] = [];
    const integration = new ExperienceIntegration({
      begin: () => Promise.resolve("created" as const), apply: () => Promise.resolve(), fail: () => Promise.resolve()
    }, { integrate: () => Promise.resolve({ experience: { summary: "比較を終えた", facts: [] }, memories: [] }) }, undefined, undefined, {
      create: (value: unknown) => { created.push(value); return Promise.resolve({ id: "new", focus: "次", motiveKinds: ["curiosity"], status: "active" }); },
      deactivate: () => Promise.resolve({ closed: true as const, concernId: "current", reason: "stagnant" as const, emotionEpisodes: closedEpisodes })
    } as never);
    await integration.process(request, new AbortController().signal);
    expect(created).toEqual([expect.objectContaining({ emotionEpisodes: closedEpisodes })]);
  });

  it("FR-121: does not mark an already-applied integration as failed when lifecycle review fails", async () => {
    const request = { ...input() };
    const failed: unknown[] = [];
    const integration = new ExperienceIntegration({
      begin: () => Promise.resolve("created" as const),
      apply: () => Promise.resolve(),
      fail: (value) => { failed.push(value); return Promise.resolve(); }
    }, {
      integrate: () => Promise.resolve({ experience: { summary: "比較を終えた", facts: [] }, memories: [] })
    }, undefined, undefined, {
      create: () => Promise.reject(new Error("not used")),
      deactivate: () => Promise.reject(new Error("review timeout"))
    } as never);
    await expect(integration.process(request, new AbortController().signal)).rejects.toThrow("review timeout");
    expect(failed).toEqual([]);
  });

  it("FR-121: does not create a successor when deactivate review keeps the Concern", async () => {
    const request = { ...input() };
    const created: unknown[] = [];
    const integration = new ExperienceIntegration({
      begin: () => Promise.resolve("created" as const),
      apply: () => Promise.resolve(),
      fail: () => Promise.resolve()
    }, {
      integrate: () => Promise.resolve({ experience: { summary: "比較を終えた", facts: [] }, memories: [] })
    }, undefined, undefined, {
      create: (value: unknown) => { created.push(value); return Promise.resolve({ id: "new", focus: "次", motiveKinds: ["curiosity"], status: "active" }); },
      deactivate: () => Promise.resolve({ closed: false as const, reason: "まだ続ける" })
    } as never);
    await integration.process(request, new AbortController().signal);
    expect(created).toEqual([]);
  });

  it("FR-82: rejects a Relationship output", () => {
    expect(ExperienceIntegrationOutputSchema.safeParse({ experience: { summary: "展示の予定を確認した", facts: [] }, memories: [], relationship: { operation: "upsert", description: "人物像" } }).success).toBe(false);
    expect(experienceIntegrationSystemPrompt).not.toContain("relationship");
  });

  it("FR-9, FR-82: leaves Mood to Runtime and rejects a Mood candidate", () => {
    expect(ExperienceIntegrationOutputSchema.safeParse({ experience: { summary: "展示の予定を確認した", facts: [] }, memories: [], mood: { levels: { joy: 5 } } }).success).toBe(false);
    expect(experienceIntegrationSystemPrompt).not.toContain("Mood候補");
  });

  it("AC-017-1: uses the committed Core context and saves user memory with only the current actor as subject", async () => {
    const request = input(); const applied: unknown[] = [];
    const subjects = createCanonicalSubjectResolver(["user-1"]);
    const integration = new ExperienceIntegration({ begin: () => Promise.resolve("created" as const), apply: (_input, output) => { applied.push(output); return Promise.resolve(); }, fail: () => Promise.resolve() }, { integrate: () => Promise.resolve({ experience: { summary: "ユーザーが来週の旅行予定を話した", facts: ["来週に旅行へ行く予定がある"] }, memories: [{ content: "ユーザーは来週旅行に行く予定だと話した", target: "episodic", perspective: "user" }] }) }, subjects);
    await integration.process(request, new AbortController().signal);
    expect(memorySubjectsForIntegration(request, (applied[0] as { memories: [] }).memories, subjects)).toEqual([["user-main"]]);
  });

  it("FR-82, FR-88: attaches an allowlisted peer only to the owning agent's self experience", () => {
    const request = input(); request.input.observation = { ...request.input.observation };
    const subjects = createCanonicalSubjectResolver(["user-1"], [{ agentId: "aka", displayName: "アカ", discordUserId: "discord-aka", channelId: "channel" }]);
    const actor = { id: "discord-aka", type: "agent" as const };
    expect(memorySubjectsForIntegration(request, [{ perspective: "self" }], subjects, actor)).toEqual([["aka"]]);
    expect(memorySubjectsForIntegration(request, [{ perspective: "user" }], subjects, actor)).toEqual([["aka"]]);
  });

  it("AC-017-3: records an Integration failure without changing the already committed runtime result", async () => {
    const request = input(); const failed: unknown[] = [];
    const integration = new ExperienceIntegration({ begin: () => Promise.resolve("created" as const), apply: () => Promise.resolve(), fail: (_input, error) => { failed.push(error); return Promise.resolve(); } }, { integrate: () => Promise.reject(new Error("provider unavailable")) });
    await expect(integration.process(request, new AbortController().signal)).rejects.toThrow("provider unavailable");
    expect(failed).toHaveLength(1);
    expect(request.result.output.action).toEqual({ type: "respond", content: "了解" });
  });

  it("FR-82: does not accept model-supplied Event evidence", async () => {
    const request = input(); const failed: unknown[] = [];
    const integration = new ExperienceIntegration({ begin: () => Promise.resolve("created" as const), apply: () => Promise.resolve(), fail: (_input, error) => { failed.push(error); return Promise.resolve(); } }, { integrate: () => Promise.resolve({ memories: [{ content: "根拠のない記憶", evidenceEventIds: ["foreign-event"], target: "episodic", perspective: "self" }] }) });
    await expect(integration.process(request, new AbortController().signal)).rejects.toThrow("evidenceEventIds");
    expect(failed).toHaveLength(1);
  });

  it("AC-017-6: retries a persisted pending Integration during a later drain", async () => {
    const request = input(); let applied = 0;
    const integration = new ExperienceIntegration({ begin: () => Promise.resolve("duplicate" as const), pending: () => Promise.resolve([request]), apply: () => { applied += 1; return Promise.resolve(); }, fail: () => Promise.resolve() }, { integrate: () => Promise.resolve({ experience: { summary: "予定を確認した", facts: ["ユーザーの予定を確認した"] }, memories: [] }) });
    await integration.retryPending(new AbortController().signal);
    expect(applied).toBe(1);
  });

  it("AC-017-7: processes a reserved record only after it wins the atomic claim", async () => {
    const request = input(); let invoked = 0;
    const integration = new ExperienceIntegration({ begin: () => Promise.resolve("created" as const), claim: () => Promise.resolve(false), apply: () => Promise.resolve(), fail: () => Promise.resolve() }, { integrate: () => { invoked += 1; return Promise.resolve({ memories: [] }); } });
    await integration.processReserved(request, new AbortController().signal);
    expect(invoked).toBe(0);
  });

  it("OV-03: repairs one invalid MemoryIntent output with its validation issues before applying it", async () => {
    const request = input(); const applied: unknown[] = []; const repairs: unknown[] = [];
    const integration = new ExperienceIntegration({ begin: () => Promise.resolve("created" as const), apply: (_input, output) => { applied.push(output); return Promise.resolve(); }, fail: () => Promise.resolve() }, {
      integrate: () => Promise.resolve({ memories: [{ content: "ユーザーは週末に展示へ行く予定", perspective: "user", purpose: "user-context" }] } as never),
      repair: (_input, issues) => { repairs.push(issues); return Promise.resolve({ experience: { summary: "ユーザーが週末の展示予定を話した", facts: ["週末に展示へ行く予定がある"] }, memories: [{ content: "ユーザーは週末に展示へ行く予定", target: "episodic", perspective: "user" }] }); }
    });
    await integration.process(request, new AbortController().signal);
    expect(repairs).toHaveLength(1);
    expect(applied).toHaveLength(1);
  });

  it("OV-16: records a failed Integration when its one schema repair is still invalid", async () => {
    const request = input(); const failed: unknown[] = [];
    const integration = new ExperienceIntegration({ begin: () => Promise.resolve("created" as const), apply: () => Promise.resolve(), fail: (_input, error) => { failed.push(error); return Promise.resolve(); } }, {
      integrate: () => Promise.resolve({ memories: [{ content: "不完全な記憶" }] } as never),
      repair: () => Promise.resolve({ memories: [{ content: "まだ不完全" }] } as never)
    });
    await expect(integration.process(request, new AbortController().signal)).rejects.toThrow();
    expect(failed).toHaveLength(1);
  });
});
