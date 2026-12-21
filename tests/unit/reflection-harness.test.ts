import { readFileSync } from "node:fs";
import { join } from "node:path";
import { z } from "zod";

import { MemoryReflectorOutputSchema, SelfReflectorOutputSchema, type ReflectionInput } from "../../src/application/reflection.js";
import {
  MAX_REFLECTION_MODEL_INPUT_TOKENS,
  REFLECTION_MAX_MODEL_CALLS,
  REFLECTION_RECURSION_LIMIT,
  TargetStructuredReflectionModel,
  reflectionStructuredOutputRepairMessageFor,
  reflectionConcernContext,
  concernReflectionModelInput,
  reflectionToolResultView,
  reflectionToolResultForModel,
  relationshipReflectionContext,
  reflectionToolRunScope,
  targetedReflectionSystemPrompt,
  targetedReflectorRepairInput,
  type ReflectionInvoker
} from "../../src/infrastructure/agent/reflection-harness.js";
import { ToolRegistry } from "../../src/application/tool-registry.js";
import { createAgentContextTools, type AgentContextToolRepository } from "../../src/infrastructure/tools/agent-context-tools.js";
import { noopLogger } from "../../src/observability/logger.js";

const skill = (name: string) => readFileSync(join(process.cwd(), "skills", name, "SKILL.md"), "utf8");

const input: ReflectionInput = {
  reflectionId: "reflection-1",
  agentId: "agent-a",
  expectedVersion: 2,
  self: { character: "丁寧に確かめる", values: "対話から学んでいる" },
  state: { concerns: [],  },
  events: [{ id: "event-1", occurredAt: "2026-01-01T00:00:00Z", summary: "約束を果たした" }],
  memories: [{ id: "memory-1", summary: "約束を果たした。信頼が深まった。", subjects: ["user"], occurredAt: "2026-01-01T00:00:00Z", createdAt: "2026-01-01T00:01:00Z" }]
};

describe("structured Reflection model", () => {
  it("FR-9: gives the Concern Reflector the Reflection-start EmotionEpisode snapshot", () => {
    const emotionEpisodes = [{ emotion: "boredom" as const, targetKind: "activity" as const, targetLabel: "展示の比較", sourceKinds: ["stimulation" as const], intensity: 4, status: "active" as const }];
    expect(concernReflectionModelInput({ ...input, emotionEpisodes })).toMatchObject({ emotionEpisodes });
    expect(targetedReflectionSystemPrompt("concern")).toContain("emotionEpisodes");
    expect(skill("reflection-concern")).toContain("emotionEpisodes");
    expect(skill("reflection-concern")).toContain("residualは対象・原因を持たない");
    expect(skill("reflection-concern")).toContain("原因は既知時のみ持つ");
    expect(targetedReflectionSystemPrompt("self-change")).toContain("substrate");
  });

  it("FR-41, FR-60: supplies only the sole active Concern and excludes inactive history", () => {
    const context = reflectionConcernContext({ ...input, state: { ...input.state, concerns: [
      { id: "active", focus: "継続中のConcern", motiveKinds: ["curiosity"], status: "active" },
      { id: "inactive", focus: "過去のConcern", motiveKinds: ["verification"], status: "inactive" }
    ] } });
    expect(context.stats).toMatchObject({ total: 2, active: 1, selected: 1, memorySelected: 1 });
    expect(context.concerns).toEqual([{ focus: "継続中のConcern", motiveKinds: ["curiosity"], status: "active" }]);
  });
  it("FR-80: hides persistent IDs from fixed Reflection inputs and repair payloads", () => {
    expect(reflectionToolResultForModel({ id: "event-1", content: "根拠", reconciliationAnchors: [{ id: "memory-1", summary: "監査専用" }], targetSnapshots: { concern: { state: "監査専用" } }, nested: { memoryId: "memory-1", cursor: "next", summary: "残す" } })).toEqual({ content: "根拠", nested: { summary: "残す" } });
  });
  it("FR-60: repairs a target Reflector against its own schema rather than the legacy combined Reflection schema", () => {
    const message = reflectionStructuredOutputRepairMessageFor("memory");
    expect(message).toContain("memories 配列だけ");
    expect(message).toContain("最大4件");
    expect(message).toContain("episodic / semantic / self-related / common-ground");
    expect(message).not.toContain("concernChanges");
  });

  it("FR-129: Self/SelfChange reflection prompts match the schema and available skills", () => {
    expect(targetedReflectionSystemPrompt("self")).toContain("入力のself");
    expect(targetedReflectionSystemPrompt("self")).not.toContain("currentSelf");
    const repair = reflectionStructuredOutputRepairMessageFor("self");
    expect(repair).toContain("出力は self だけ");
    expect(repair).not.toContain("evidenceMemoryIds");
    expect(skill("reflection-self-change")).toContain("stateChanges");
    expect(skill("reflection-self-change")).toContain("substrate");
    expect(skill("reflection-self-change")).toContain("selfChange");
    expect(targetedReflectionSystemPrompt("self-change")).toContain("skill_read name=reflection-self-change");
    expect(targetedReflectionSystemPrompt("self-change")).toContain("preserved / uncertaintyは200文字以内");
    expect(targetedReflectorRepairInput({}, z.object({}), [], {})).toMatchObject({ instruction: expect.not.stringContaining("空配列") });
  });

  it("FR-9, FR-41: keeps the Self Reflector from writing emotion state", () => {
    expect(SelfReflectorOutputSchema.safeParse({ }).success).toBe(true);
    expect(targetedReflectionSystemPrompt("self")).toContain("reflection-self");
    expect(skill("reflection-self")).not.toContain("Mood");
  });

  it("FR-6, FR-41, FR-42: describes the complete Self and keeps its skill focused", () => {
    const schema = z.toJSONSchema(SelfReflectorOutputSchema);
    const self = (schema.properties as Record<string, Record<string, unknown>>).self;
    expect(self).toBeDefined();
    const text = skill("reflection-self");
    expect(text).toContain("Scheduled Task");
    expect(text).toContain("Concern");
    expect(text).toContain("Desire");
    expect(text).toContain("## Selfを出す条件");
    expect(targetedReflectionSystemPrompt("self")).not.toContain("Commitment");
  });

  it("FR-42: scopes Relationship evidence to the bound subject", () => {
    const scoped = relationshipReflectionContext({
      ...input,
      relationshipTargets: [{ subjectId: "user-main", aspects: {} }],
      events: [
        { id: "user-event", occurredAt: "2026-01-01T00:00:00Z", summary: "ユーザーの発言", subjects: ["user-main"] },
        { id: "other-event", occurredAt: "2026-01-01T00:00:01Z", summary: "別の人物の発言", subjects: ["aka"] },
        { id: "mixed-event", occurredAt: "2026-01-01T00:00:02Z", summary: "複数人物の発言", subjects: ["user-main", "aka"] }
      ],
      memories: [
        { id: "user-memory", summary: "ユーザーについて", subjects: ["user-main"], occurredAt: "2026-01-01T00:00:00Z", createdAt: "2026-01-01T00:00:00Z" },
        { id: "other-memory", summary: "別の人物について", subjects: ["aka"], occurredAt: "2026-01-01T00:00:00Z", createdAt: "2026-01-01T00:00:00Z" },
        { id: "mixed-memory", summary: "複数人物について", subjects: ["user-main", "aka"], occurredAt: "2026-01-01T00:00:00Z", createdAt: "2026-01-01T00:00:00Z" }
      ]
    });
    expect(scoped.events.map(({ id }) => id)).toEqual(["user-event"]);
    expect(scoped.memories.map(({ id }) => id)).toEqual(["user-memory"]);
  });

  it("FR-42: keeps the Relationship skill to durable current state only", () => {
    const text = skill("reflection-relationship");
    expect(text).toContain("人物像");
    expect(text).toContain("約束");
    expect(text).toContain("Task名");
  });

  it("FR-71: gives each Memory Event batch an independent stable tool idempotency scope", () => {
    const event = input.events[0];
    if (event === undefined) throw new Error("Reflection fixture Event is missing");
    const firstBatch = { ...input, events: [{ ...event, id: "event-1" }] };
    const secondBatch = { ...input, events: [{ ...event, id: "event-33" }] };

    expect(reflectionToolRunScope("memory", firstBatch)).toBe("reflection-1:memory:event-1");
    expect(reflectionToolRunScope("memory", firstBatch)).toBe(reflectionToolRunScope("memory", firstBatch));
    expect(reflectionToolRunScope("memory", secondBatch)).toBe("reflection-1:memory:event-33");
    expect(reflectionToolRunScope("memory", secondBatch)).not.toBe(reflectionToolRunScope("memory", firstBatch));
    expect(reflectionToolRunScope("concern", secondBatch)).toBe("reflection-1:concern");
  });

  it("FR-81: reserves the default 32-call session budget for evidence reads and final Reflector output", () => {
    expect(REFLECTION_MAX_MODEL_CALLS).toBe(32);
  });

  it("FR-60, NFR-3: keeps target-specific maintenance instructions in runtime Skills", () => {
    expect(skill("reflection-memory")).toContain("Memoryだけを扱う");
    expect(skill("reflection-concern")).toContain("局所参照を出力しない");
    expect(skill("reflection-relationship")).toContain("relationshipTarget");
    expect(skill("reflection-relationship")).toContain("personModelChanges");
    expect(skill("reflection-relationship")).not.toContain("subjectId");
    expect(skill("reflection-self")).not.toContain("Mood");
    expect(skill("reflection-memory")).toContain("構造化出力Toolを必ず1回");
    expect(skill("reflection-memory")).toContain('{"memories":[]}');
    expect(skill("reflection-memory")).toContain("既存Memoryを更新しない");
    expect(skill("reflection-memory")).toContain("self`や`user`は`perspective`");
    expect(skill("reflection-memory")).toContain("最大4件");
    expect(skill("reflection-memory")).toContain("Event ID、subject ID、局所参照は絶対に出力しない");
  });

  it("FR-71: gives a Formation Reflector only its bounded Event batch, not existing Memory bodies", async () => {
    const seen: string[] = [];
    const invoker: ReflectionInvoker = { invoke: (messages) => { seen.push(messages[0]?.content ?? ""); return Promise.resolve({ structuredResponse: { memories: [] } }); } };
    await new TargetStructuredReflectionModel(invoker, invoker, MemoryReflectorOutputSchema, "formation", noopLogger)
      .reflect({ reflectionId: "reflection-1", events: input.events }, new AbortController().signal, input.agentId, input.reflectionId);
    expect(seen[0]).not.toContain("memory-1");
  });

  it("FR-42, FR-65: retries a target Reflector with the original scoped input and no read invoker", async () => {
    const firstMessages: string[] = [];
    const repairMessages: string[] = [];
    const first: ReflectionInvoker = { invoke: (messages) => { firstMessages.push(messages[0]?.content ?? ""); return Promise.resolve({}); } };
    const repair: ReflectionInvoker = { invoke: (messages) => { repairMessages.push(messages[0]?.content ?? ""); return Promise.resolve({ structuredResponse: { memories: [] } }); } };
    const scoped = { events: input.events.map(({ occurredAt, summary }) => ({ occurredAt, summary })), memories: input.memories.map(({ summary, occurredAt }) => ({ summary, occurredAt })) };

    await expect(new TargetStructuredReflectionModel(first, repair, MemoryReflectorOutputSchema, "memory prompt", noopLogger).reflect(scoped, new AbortController().signal, input.agentId, input.reflectionId)).resolves.toEqual({ output: { memories: [] }, toolExecutions: [] });

    expect(firstMessages).toHaveLength(1);
    expect(repairMessages).toHaveLength(1);
    const payload = JSON.parse(repairMessages[0] ?? "{}") as Record<string, unknown>;
    expect(payload.input).toEqual(scoped);
    expect(payload).not.toHaveProperty("allowedEventIds");
    expect(payload).not.toHaveProperty("allowedMemoryIds");
    expect(payload.outputSchema).toBeDefined();
    expect(payload.validationIssues).toEqual([{ code: "custom", path: [], message: "Reflector returned no structured output after its Tool loop" }]);
    expect(payload.invalidOutput).toBeNull();
  });

  it("FR-42, NFR-7: repairs five Memory candidates into the schema maximum of four", async () => {
    const memory = (index: number) => ({
      content: `今後も使う経験 ${String(index)}`,
      target: "semantic",
      perspective: "self"
    });
    const first: ReflectionInvoker = { invoke: () => Promise.resolve({ structuredResponse: { memories: [1, 2, 3, 4, 5].map(memory) } }) };
    const repair: ReflectionInvoker = { invoke: () => Promise.resolve({ structuredResponse: { memories: [1, 2, 3, 4].map(memory) } }) };

    const result = await new TargetStructuredReflectionModel(first, repair, MemoryReflectorOutputSchema, "memory prompt", noopLogger)
      .reflect({ reflectionId: input.reflectionId, events: input.events }, new AbortController().signal, input.agentId, input.reflectionId);

    expect((result.output as { memories: unknown[] }).memories).toHaveLength(4);
  });

  it("FR-42, FR-77: includes fixed input, schema, and validation details without record IDs in a repair payload", () => {
    const payload = targetedReflectorRepairInput({ events: [{ id: "event-1" }], memories: [{ id: "memory-1" }] }, MemoryReflectorOutputSchema, [{ path: ["memories"] }], { unexpected: true, echoed: { memoryId: "memory-1", evidenceEventIds: ["event-1"] } });
    expect(payload).toMatchObject({ validationIssues: [{ path: ["memories"] }], invalidOutput: { unexpected: true } });
    expect(JSON.stringify(payload)).not.toContain("memory-1");
    expect(JSON.stringify(payload)).not.toContain("event-1");
    expect(payload).not.toHaveProperty("allowedEventIds");
    expect(payload).not.toHaveProperty("allowedMemoryIds");
  });

});
