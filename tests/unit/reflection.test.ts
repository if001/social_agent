import { ConcernReflectorOutputSchema, MemoryReconciliationOutputSchema, MemoryReflectorOutputSchema, Reflection, ReflectionOutputSchema, RelationshipReflectorOutputSchema, TargetedReflection, type ReflectionInput, type ReflectionOutput } from "../../src/application/reflection.js";

const input: ReflectionInput = {
  reflectionId: "reflection-1", agentId: "agent-a", expectedVersion: 2,
  self: { identity: "Agent A", disposition: "丁寧に確かめる", selfStory: "対話から学んでいる", commitments: ["約束を守る"] },
  state: { mood: { updatedAt: "2026-01-01T00:00:00.000Z", levels: {} }, concerns: [], relationships: [] },
  events: [{ id: "event-1", occurredAt: "2026-01-01T00:00:00Z", summary: "約束を果たした" }],
  memories: [{ id: "memory-1", summary: "約束を果たした。信頼が深まった。", subjects: ["user"], occurredAt: "2026-01-01T00:00:00Z", createdAt: "2026-01-01T00:01:00Z" }]
};

describe("Reflection", () => {
  it("FR-77, FR-78: Memory Reflector candidates contain no persistent Event, Memory, or subject IDs", () => {
    const memory = {
      content: "ユーザーは展示を訪れる予定を話した",
      target: "episodic" as const,
      perspective: "user" as const
    };
    expect(MemoryReflectorOutputSchema.safeParse({ memories: [memory] }).success).toBe(true);
    expect(MemoryReflectorOutputSchema.safeParse({ memories: [memory] }).success).toBe(true);
    expect(MemoryReflectorOutputSchema.safeParse({ memories: [{ ...memory, evidenceEventIds: ["event-1"] }] }).success).toBe(false);
    expect(MemoryReflectorOutputSchema.safeParse({ memories: [{ ...memory, subjects: ["user"] }] }).success).toBe(false);
    expect(MemoryReflectorOutputSchema.safeParse({ memories: [{ ...memory, confidence: "high" }] }).success).toBe(false);
    expect(MemoryReflectorOutputSchema.safeParse({ memories: [{ ...memory, purpose: "user-context" }] }).success).toBe(false);
    expect(MemoryReflectorOutputSchema.safeParse({ memories: [{ ...memory, source: "agent-a" }] }).success).toBe(false);
    expect(MemoryReflectorOutputSchema.safeParse({ memories: [{ ...memory, target: "self" }] }).success).toBe(false);
    expect(MemoryReflectorOutputSchema.safeParse({ memories: [] }).success).toBe(true);
  });

  it("FR-77, FR-79: Reconciliation is bound by Runtime and accepts no anchor or evidence IDs", () => {
    expect(MemoryReconciliationOutputSchema.safeParse({ changes: [{ operation: "keep" }] }).success).toBe(true);
    expect(MemoryReconciliationOutputSchema.safeParse({ changes: [{ operation: "update", content: "訂正後" }] }).success).toBe(true);
    expect(MemoryReconciliationOutputSchema.safeParse({ changes: [{ operation: "update", content: "訂正後", memoryId: "memory-1" }] }).success).toBe(false);
    expect(MemoryReconciliationOutputSchema.safeParse({ changes: [{ operation: "update", content: "訂正後", evidenceEventIds: ["event-1"] }] }).success).toBe(false);
  });

  it("FR-77: Relationship Reflector identifies an existing relationship by text, never subject ID", () => {
    expect(RelationshipReflectorOutputSchema.safeParse({ relationshipChanges: [{ operation: "upsert", currentDescription: "率直に話せる", description: "予定を確かめ合う" }] }).success).toBe(true);
    expect(RelationshipReflectorOutputSchema.safeParse({ relationshipChanges: [{ operation: "upsert", subjectId: "user", description: "予定を確かめ合う" }] }).success).toBe(false);
  });

  it("FR-44: Concern Reflector cannot create or derive a new Concern", () => {
    expect(ConcernReflectorOutputSchema.safeParse({ concernChanges: [{ operation: "create", description: "新しい関心", whyItMatters: "経験に由来する" }] }).success).toBe(false);
    expect(ConcernReflectorOutputSchema.safeParse({ concernChanges: [{ operation: "derive", description: "派生関心", whyItMatters: "経験に由来する" }] }).success).toBe(false);
  });

  it("FR-13, FR-77: discards a Memory Reflector's unknown Event ID without failing valid Memory", async () => {
    const failures: unknown[] = [];
    const reflection = new TargetedReflection({
      load: () => Promise.resolve(input), refresh: (value) => Promise.resolve(value),
      beginTarget: (_input, target) => Promise.resolve(target === "memory" ? "pending" : "completed"),
      memoryBatches: (value) => Promise.resolve([{ batchIndex: 0, events: value.events }]), beginMemoryBatch: () => Promise.resolve("pending"), commitMemoryBatch: () => Promise.resolve(), failMemoryBatch: () => Promise.resolve(), completeMemoryTarget: () => Promise.resolve(),
      commitTarget: () => Promise.resolve(), failTarget: (_input, _target, error) => { failures.push(error); return Promise.resolve(); },
      blockTarget: () => Promise.resolve(), complete: () => Promise.resolve(), fail: () => Promise.resolve()
    }, {
      reflect: () => Promise.resolve({ output: { memories: [{ content: "根拠外の記憶", evidenceEventIds: ["foreign-event"], target: "episodic", perspective: "self", subjects: [] }] }, toolExecutions: [] })
    });
    await reflection.process("reflection-1", "agent-a", new AbortController().signal);
    expect(failures).toHaveLength(0);
  });

  it("FR-71: processes a fixed 64 Event Session as four 16-Event Formation batches before one integration pass", async () => {
    const events = Array.from({ length: 64 }, (_, index) => ({ id: `event-${String(index + 1)}`, occurredAt: `2026-01-01T00:${String(Math.floor(index / 60)).padStart(2, "0")}:${String(index % 60).padStart(2, "0")}Z`, summary: `Event ${String(index + 1)}` }));
    const calls: { target: string; eventIds: readonly string[] }[] = [];
    const committed: number[] = [];
    const completeMemory: string[] = [];
    const reflection = new TargetedReflection({
      load: () => Promise.resolve({ ...input, events }), refresh: (value) => Promise.resolve(value),
      beginTarget: () => Promise.resolve("pending"),
      memoryBatches: (value) => Promise.resolve([0, 1, 2, 3].map((batchIndex) => ({ batchIndex, events: value.events.slice(batchIndex * 16, (batchIndex + 1) * 16) }))),
      beginMemoryBatch: () => Promise.resolve("pending"),
      commitMemoryBatch: (_input, batch) => { committed.push(batch.batchIndex); return Promise.resolve(); },
      failMemoryBatch: () => Promise.resolve(), completeMemoryTarget: (value) => { completeMemory.push(value.reflectionId); return Promise.resolve(); },
      commitTarget: () => Promise.resolve(), failTarget: () => Promise.resolve(), blockTarget: () => Promise.resolve(), complete: () => Promise.resolve(), fail: () => Promise.resolve()
    }, { reflect: (target, value) => {
      calls.push({ target, eventIds: value.events.map(({ id }) => id) });
      if (target === "memory") return Promise.resolve({ output: { memories: [{ content: `Memory ${String(value.events[0]?.summary)}`, target: "episodic", perspective: "self" }] }, toolExecutions: [] });
      if (target === "concern") return Promise.resolve({ output: { concernChanges: [] }, toolExecutions: [] });
      if (target === "relationship") return Promise.resolve({ output: { relationshipChanges: [] }, toolExecutions: [] });
      return Promise.resolve({ output: { evidenceMemoryIds: [] }, toolExecutions: [] });
    } });
    await reflection.process("reflection-1", "agent-a", new AbortController().signal);
    expect(calls.filter(({ target }) => target === "memory").map(({ eventIds }) => eventIds.length)).toEqual([16, 16, 16, 16]);
    expect(calls.map(({ target }) => target)).toEqual(["memory", "memory", "memory", "memory", "concern", "relationship", "self-mood"]);
    expect(committed).toEqual([0, 1, 2, 3]);
    expect(completeMemory).toEqual(["reflection-1"]);
  });

  it("FR-60, NFR-17: retries only the failed Memory batch and leaves a completed batch untouched", async () => {
    const events = Array.from({ length: 64 }, (_, index) => ({ id: `retry-event-${String(index + 1)}`, occurredAt: "2026-01-01T00:00:00Z", summary: `Event ${String(index + 1)}` }));
    const retried: string[][] = [];
    const calls: string[] = [];
    const reflection = new TargetedReflection({
      load: () => Promise.resolve({ ...input, events }), refresh: (value) => Promise.resolve(value), beginTarget: () => Promise.resolve("pending"),
      memoryBatches: (value) => Promise.resolve([{ batchIndex: 0, events: value.events.slice(0, 32) }, { batchIndex: 1, events: value.events.slice(32) }]),
      beginMemoryBatch: (_input, batch) => Promise.resolve(batch.batchIndex === 0 ? "completed" : "pending"),
      commitMemoryBatch: (_input, batch) => { retried.push(batch.events.map(({ id }) => id)); return Promise.resolve(); }, failMemoryBatch: () => Promise.resolve(), completeMemoryTarget: () => Promise.resolve(),
      commitTarget: () => Promise.resolve(), failTarget: () => Promise.resolve(), blockTarget: () => Promise.resolve(), complete: () => Promise.resolve(), fail: () => Promise.resolve()
    }, { reflect: (target) => {
      calls.push(target);
      if (target === "memory") return Promise.resolve({ output: { memories: [{ content: "Retry memory", target: "episodic", perspective: "self" }] }, toolExecutions: [] });
      if (target === "concern") return Promise.resolve({ output: { concernChanges: [] }, toolExecutions: [] });
      if (target === "relationship") return Promise.resolve({ output: { relationshipChanges: [] }, toolExecutions: [] });
      return Promise.resolve({ output: { evidenceMemoryIds: [] }, toolExecutions: [] });
    } });
    await reflection.process("reflection-1", "agent-a", new AbortController().signal);
    expect(calls.filter((target) => target === "memory")).toEqual(["memory"]);
    expect(retried).toEqual([["retry-event-33", ...Array.from({ length: 31 }, (_, index) => `retry-event-${String(index + 34)}`)]]);
  });

  it("FR-41, FR-60: executes target Reflectors in dependency order and blocks downstream targets after Memory fails", async () => {
    const calls: string[] = [];
    const statuses: string[] = [];
    const reflection = new TargetedReflection({
      load: () => Promise.resolve(input),
      refresh: (value) => Promise.resolve(value),
      beginTarget: (_input, target) => { statuses.push(`begin:${target}`); return Promise.resolve("pending"); },
      memoryBatches: (value) => Promise.resolve([{ batchIndex: 0, events: value.events }]), beginMemoryBatch: () => Promise.resolve("pending"), commitMemoryBatch: () => Promise.resolve(), failMemoryBatch: () => Promise.resolve(), completeMemoryTarget: () => Promise.resolve(),
      commitTarget: (_input, target) => { statuses.push(`completed:${target}`); return Promise.resolve(); },
      failTarget: (_input, target, error) => { statuses.push(`failed:${target}:${error instanceof Error ? error.message : "unknown"}`); return Promise.resolve(); },
      blockTarget: (_input, target) => { statuses.push(`blocked:${target}`); return Promise.resolve(); },
      complete: () => Promise.resolve(),
      fail: () => Promise.resolve()
    }, {
      reflect: (target) => {
        calls.push(target);
        if (target === "memory") return Promise.reject(new Error("memory unavailable"));
        return Promise.resolve({ output: {}, toolExecutions: [] });
      }
    });
    await reflection.process("reflection-1", "agent-a", new AbortController().signal);
    expect(calls).toEqual(["memory"]);
    expect(statuses).toEqual(["begin:memory", "failed:memory:memory unavailable", "blocked:concern", "blocked:relationship", "blocked:self-mood", "blocked:self-change"]);
  });

  it("FR-42, FR-60: skips completed targets when a pending Session retries only its failed Concern", async () => {
    const calls: string[] = [];
    const refreshed: string[] = [];
    const reflection = new TargetedReflection({
      load: () => Promise.resolve(input),
      refresh: (value) => { refreshed.push(value.reflectionId); return Promise.resolve(value); },
      beginTarget: (_input, target) => Promise.resolve(target === "memory" || target === "relationship" ? "completed" : "pending"),
      memoryBatches: (value) => Promise.resolve([{ batchIndex: 0, events: value.events }]), beginMemoryBatch: () => Promise.resolve("pending"), commitMemoryBatch: () => Promise.resolve(), failMemoryBatch: () => Promise.resolve(), completeMemoryTarget: () => Promise.resolve(),
      commitTarget: () => Promise.resolve(), failTarget: () => Promise.resolve(), blockTarget: () => Promise.resolve(), complete: () => Promise.resolve(), fail: () => Promise.resolve()
    }, { reflect: (target) => { calls.push(target); return Promise.resolve({ output: target === "concern" ? { concernChanges: [] } : { evidenceMemoryIds: [] }, toolExecutions: [] }); } });
    await reflection.process("reflection-1", "agent-a", new AbortController().signal);
    expect(calls).toEqual(["concern", "self-mood"]);
    expect(refreshed).toEqual(["reflection-1", "reflection-1", "reflection-1", "reflection-1", "reflection-1"]);
  });

  it("AC-184-1, FR-129: does not invoke self-change without a self / relationship / concern change", async () => {
    const reflected: string[] = []; const committed: string[] = [];
    const noChange = { ...input, stateChanges: [{ target: "memory", operation: "set" }] };
    const reflection = new TargetedReflection({
      load: () => Promise.resolve(noChange), refresh: (value) => Promise.resolve(value),
      beginTarget: () => Promise.resolve("pending"), memoryBatches: () => Promise.resolve([]), beginMemoryBatch: () => Promise.resolve("completed"), commitMemoryBatch: () => Promise.resolve(), failMemoryBatch: () => Promise.resolve(), completeMemoryTarget: () => Promise.resolve(),
      commitTarget: (_input, target) => { committed.push(target); return Promise.resolve(); }, failTarget: () => Promise.resolve(), blockTarget: () => Promise.resolve(), complete: () => Promise.resolve(), fail: () => Promise.resolve()
    }, { reflect: (target) => { reflected.push(target); const output = target === "memory" ? { memories: [] } : target === "concern" ? { concernChanges: [] } : target === "relationship" ? { relationshipChanges: [] } : { evidenceMemoryIds: [] }; return Promise.resolve({ output, toolExecutions: [] }); } });
    await reflection.process("reflection-1", "agent-a", new AbortController().signal);
    expect(reflected).not.toContain("self-change");
    expect(committed).toContain("self-change");
  });

  it("FR-129: invokes the model for the self-change target and commits its result", async () => {
    const statuses: string[] = []; const reflected: string[] = []; const committed: unknown[] = [];
    const withChanges = { ...input, stateChanges: [{ target: "relationships", operation: "set" }] };
    const reflection = new TargetedReflection({
      load: () => Promise.resolve(withChanges), refresh: (value) => Promise.resolve(value),
      beginTarget: (_input, target) => Promise.resolve(target === "memory" || target === "relationship" || target === "self-mood" || target === "concern" ? "completed" : "pending"),
      memoryBatches: () => Promise.resolve([]), beginMemoryBatch: () => Promise.resolve("completed"), commitMemoryBatch: () => Promise.resolve(), failMemoryBatch: () => Promise.resolve(), completeMemoryTarget: () => Promise.resolve(),
      commitTarget: (_input, target, result) => { statuses.push(`commit:${target}`); committed.push((result as { readonly output?: unknown }).output); return Promise.resolve(); },
      failTarget: (_input, target) => { statuses.push(`failed:${target}`); return Promise.resolve(); }, blockTarget: (_input, target) => { statuses.push(`blocked:${target}`); return Promise.resolve(); }, complete: () => Promise.resolve(), fail: () => Promise.resolve()
    }, { reflect: (target) => { reflected.push(target); return Promise.resolve({ output: target === "self-change" ? { selfChange: { changed: "Relationshipが更新された", preserved: "他の関係は維持された", reason: "経験を照合した", uncertainty: "変化の程度は不明" } } : {}, toolExecutions: [] }); } });
    await reflection.process("reflection-1", "agent-a", new AbortController().signal);
    expect(reflected).toContain("self-change");
    expect(statuses).toContain("commit:self-change");
    expect(committed).toContainEqual({ selfChange: { changed: "Relationshipが更新された", preserved: "他の関係は維持された", reason: "経験を照合した", uncertainty: "変化の程度は不明" } });
  });

  it("FR-41, FR-79: completes Reconciliation only after every Runtime-bound anchor is committed", async () => {
    const first = input.memories[0];
    if (first === undefined) throw new Error("first Memory fixture is missing");
    const second = { ...first, id: "memory-2", summary: "後から確かめる経験" };
    const commits: string[] = [];
    const completions: string[] = [];
    const reflection = new TargetedReflection({
      load: () => Promise.resolve(input), refresh: (value) => Promise.resolve(value), reconciliationInput: (value) => Promise.resolve({ ...value, memories: [first, second] }),
      beginTarget: (_value, target) => Promise.resolve(target === "reconciliation" ? "pending" : "completed"),
      memoryBatches: () => Promise.resolve([]), beginMemoryBatch: () => Promise.resolve("completed"), commitMemoryBatch: () => Promise.resolve(), failMemoryBatch: () => Promise.resolve(), completeMemoryTarget: () => Promise.resolve(),
      commitTarget: (value, target) => { const anchor = value.memories[0]; if (target === "reconciliation" && anchor !== undefined) commits.push(anchor.id); return Promise.resolve(); },
      completeTarget: (_value, target) => { completions.push(target); return Promise.resolve(); },
      failTarget: () => Promise.resolve(), blockTarget: () => Promise.resolve(), complete: () => Promise.resolve(), fail: () => Promise.resolve()
    }, { reflect: () => Promise.resolve({ output: { changes: [{ operation: "keep" }] }, toolExecutions: [] }) });
    await reflection.process("reflection-1", "agent-a", new AbortController().signal);
    expect(commits).toEqual(["memory-1", "memory-2"]);
    expect(completions).toEqual(["reconciliation"]);
  });

  it("FR-41, FR-60: passes Memory committed in this Session to a later Concern Reflector for existing Concern organization", async () => {
    const committedMemory = { id: "memory-created", summary: "新しく確定した経験。次の関心の根拠。", subjects: ["user"], occurredAt: "2026-01-01T00:02:00Z", createdAt: "2026-01-01T00:02:00Z" };
    const concernInputs: ReflectionInput[] = [];
    const reflection = new TargetedReflection({
      load: () => Promise.resolve({ ...input, state: { ...input.state, concerns: [{ id: "existing", focus: "既存の関心", motiveKinds: ["verification"], status: "active" }] } }),
      refresh: (value) => Promise.resolve({ ...value, memories: [...value.memories, committedMemory] }),
      beginTarget: () => Promise.resolve("pending"), memoryBatches: (value) => Promise.resolve([{ batchIndex: 0, events: value.events }]), beginMemoryBatch: () => Promise.resolve("pending"), commitMemoryBatch: () => Promise.resolve(), failMemoryBatch: () => Promise.resolve(), completeMemoryTarget: () => Promise.resolve(), commitTarget: () => Promise.resolve(), failTarget: () => Promise.resolve(), blockTarget: () => Promise.resolve(), complete: () => Promise.resolve(), fail: () => Promise.resolve()
    }, {
      reflect: (target, value) => {
        if (target === "memory") return Promise.resolve({ output: { memories: [{ content: committedMemory.summary, target: "episodic", perspective: "user" }] }, toolExecutions: [] });
        if (target === "concern") { concernInputs.push(value); return Promise.resolve({ output: { concernChanges: [{ operation: "upsert", currentFocus: "既存の関心", focus: "経験を踏まえた既存の関心", motiveKinds: ["verification"], status: "active" }] }, toolExecutions: [] }); }
        if (target === "relationship") return Promise.resolve({ output: { relationshipChanges: [] }, toolExecutions: [] });
        return Promise.resolve({ output: { evidenceMemoryIds: [] }, toolExecutions: [] });
      }
    });
    await reflection.process("reflection-1", "agent-a", new AbortController().signal);
    expect(concernInputs[0]?.memories.map(({ id }) => id)).toContain("memory-created");
  });
  it("FR-41: commits one maintenance result and treats a duplicate commit as success", async () => {
    const output: ReflectionOutput = { memories: [], concernChanges: [], relationshipChanges: [], evidenceMemoryIds: [] };
    const commits: ReflectionOutput[] = [];
    const reflection = new Reflection({ load: () => Promise.resolve(input), commit: (_input, value) => { commits.push(value); return Promise.resolve("duplicate"); }, fail: () => Promise.resolve() }, { reflect: () => Promise.resolve(output) });
    await expect(reflection.process("reflection-1", "agent-a", new AbortController().signal)).resolves.toEqual(output);
    expect(commits).toEqual([output]);
  });

  it("FR-41, NFR-2: requires grounded evidence for a Self change", () => {
    expect(ReflectionOutputSchema.safeParse({ memories: [], concernChanges: [], relationshipChanges: [], self: input.self, evidenceMemoryIds: [] }).success).toBe(false);
    expect(ReflectionOutputSchema.safeParse({ memories: [], concernChanges: [], relationshipChanges: [], self: { ...input.self, selfStory: "約束を重ねて信頼を育てている" }, evidenceMemoryIds: ["memory-1"] }).success).toBe(true);
  });

  it("NFR-1, NFR-2: rejects evidence outside the loaded Agent context and records failure", async () => {
    const failures: unknown[] = [];
    const reflection = new Reflection({ load: () => Promise.resolve(input), commit: () => Promise.resolve("committed"), fail: (_input, error) => { failures.push(error); return Promise.resolve(); } }, { reflect: () => Promise.resolve({ memories: [], concernChanges: [], relationshipChanges: [], self: input.self, evidenceMemoryIds: ["foreign-memory"] }) });
    await expect(reflection.process("reflection-1", "agent-a", new AbortController().signal)).rejects.toMatchObject({ code: "VALIDATION" });
    expect(failures).toHaveLength(1);
  });

  it("FR-25, FR-41, FR-44: rejects a new Concern during Reflection", async () => {
    const output = { memories: [], concernChanges: [{ operation: "create", concern: { focus: "新しい対象", motiveKinds: ["curiosity"], status: "active" } }], relationshipChanges: [], evidenceMemoryIds: ["memory-1"] };
    const reflection = new Reflection({ load: () => Promise.resolve(input), commit: () => Promise.resolve("committed"), fail: () => Promise.resolve() }, { reflect: () => Promise.resolve(output as unknown as ReflectionOutput) });
    await expect(reflection.process("reflection-1", "agent-a", new AbortController().signal)).rejects.toThrow();
  });

  it("FR-25, FR-44: rejects any new Concern shape during Reflection", () => {
    expect(ReflectionOutputSchema.safeParse({ memories: [], concernChanges: [{ operation: "create", concern: { description: "新しい対象を調べる", whyItMatters: "知りたいため", status: "active" } }], relationshipChanges: [], evidenceMemoryIds: [] }).success).toBe(false);
    expect(ReflectionOutputSchema.safeParse({ memories: [], concernChanges: [{ operation: "create", concern: { description: "新しい対象を調べる", status: "active" } }], relationshipChanges: [], evidenceMemoryIds: ["memory-1"] }).success).toBe(false);
    expect(ReflectionOutputSchema.safeParse({ memories: [], concernChanges: [{ operation: "create", concern: { description: "新しい対象を調べる", whyItMatters: "知りたいため", status: "satisfied" } }], relationshipChanges: [], evidenceMemoryIds: ["memory-1"] }).success).toBe(false);
  });

  it("FR-25, FR-44: rejects multiple new Concerns per Reflection", () => {
    const create = (index: number) => ({ operation: "create" as const, concern: { description: `新しい対象${String(index)}`, whyItMatters: "知りたいため", status: "active" as const } });
    expect(ReflectionOutputSchema.safeParse({ memories: [], concernChanges: [create(1), create(2), create(3), create(4)], relationshipChanges: [], evidenceMemoryIds: ["memory-1"] }).success).toBe(false);
    expect(ReflectionOutputSchema.safeParse({ memories: [], concernChanges: [create(1), create(2), create(3)], relationshipChanges: [], evidenceMemoryIds: ["memory-1"] }).success).toBe(false);
  });

  it("FR-25, FR-44: rejects upsert of an unknown existing Concern", async () => {
    const reflection = new Reflection({ load: () => Promise.resolve(input), commit: () => Promise.resolve("committed"), fail: () => Promise.resolve() }, { reflect: () => Promise.resolve({ memories: [], concernChanges: [{ operation: "upsert", concern: { id: "new-concern", focus: "新しい対象", motiveKinds: ["curiosity"], status: "active" } }], relationshipChanges: [], evidenceMemoryIds: [] }) });
    await expect(reflection.process("reflection-1", "agent-a", new AbortController().signal)).rejects.toThrow("unknown Concern");
  });
});
