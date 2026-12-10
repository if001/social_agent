import { ToolRegistry } from "../../src/application/tool-registry.js";
import { createScheduledTaskTools, type ScheduledTaskToolRepository } from "../../src/infrastructure/tools/scheduled-task-tools.js";
import { SequenceIdGenerator } from "../../src/infrastructure/system.js";

describe("Scheduled Task tools", () => {
  it("FR-40: describes the task fields without duplicating execution rules", () => {
    const repository = {} as ScheduledTaskToolRepository;
    const definitions = new ToolRegistry(createScheduledTaskTools(repository, new SequenceIdGenerator([]), () => new Date("2026-01-01T00:00:00Z"))).definitions();
    const create = definitions.find(({ name }) => name === "schedule_task");
    const update = definitions.find(({ name }) => name === "scheduled_task_update");
    const properties = create?.inputSchema.properties as Record<string, { description?: string; maxLength?: number }> | undefined;
    const updateProperties = update?.inputSchema.properties as Record<string, { description?: string; maxLength?: number }> | undefined;

    expect(create?.description).toContain("人から明示された将来依頼");
    expect(create?.description).toContain("会話の次の一手や単なる再検討には使わず");
    expect(update?.description).toContain("会話の次の一手や単なる再検討");
    expect(properties?.["executeAt"]?.description).toContain("実行する将来のISO 8601日時");
    expect(properties?.["instruction"]).toMatchObject({
      description: "期限到来時に実行する仕事だけを1〜2文で書く。必要なら対象、参照する情報、期待する結果を含める。実行日時、予約理由、送信先、Toolの使い方、共通動作規則は書かない",
      maxLength: 1_000
    });
    expect(properties).not.toHaveProperty("reason");
    expect(create?.inputSchema.required).not.toContain("reason");
    expect(properties).not.toHaveProperty("destination");
    expect(updateProperties?.["instruction"]).toMatchObject(properties?.["instruction"] ?? {});
    expect(updateProperties).not.toHaveProperty("reason");
    expect(updateProperties).not.toHaveProperty("destination");
  });

  it("FR-40: creates a reservation without executing its instruction and reuses the idempotency key", async () => {
    let calls = 0; const repository: ScheduledTaskToolRepository = { create: () => { calls += 1; return Promise.resolve({ id: "task-1", executeAt: new Date("2026-01-02T00:00:00Z"), instruction: "結果を知らせる", status: "scheduled", attempt: 0 }); }, list: () => Promise.resolve([]), cancel: () => Promise.resolve(undefined), update: () => Promise.resolve(undefined) };
    const registry = new ToolRegistry(createScheduledTaskTools(repository, new SequenceIdGenerator(["task-1", "unused"]), () => new Date("2026-01-01T00:00:00Z")));
    const context = { agentId: "agent-a", runId: "run-1", eventId: "event-1", idempotencyKey: "run-1:call-1" };
    const input = { executeAt: "2026-01-02T00:00:00Z", instruction: "結果を知らせる" };
    await expect(registry.execute("schedule_task", input, context, new AbortController().signal)).resolves.toMatchObject({ ok: true, value: { id: "task-1", status: "scheduled" } });
    await registry.execute("schedule_task", input, context, new AbortController().signal);
    expect(calls).toBe(1);
  });

  it("FR-40: rejects a past execution time", async () => {
    const repository = {} as ScheduledTaskToolRepository;
    const registry = new ToolRegistry(createScheduledTaskTools(repository, new SequenceIdGenerator(["task-1"]), () => new Date("2026-01-02T00:00:00Z")));
    await expect(registry.execute("schedule_task", { executeAt: "2026-01-01T00:00:00Z", instruction: "old" }, { agentId: "agent-a", runId: "run-1", eventId: "event-1", idempotencyKey: "key" }, new AbortController().signal)).rejects.toMatchObject({ code: "VALIDATION" });
  });

  it("FR-40: accepts a 1,000 character instruction and rejects a 1,001 character instruction", async () => {
    const repository: ScheduledTaskToolRepository = { create: () => Promise.resolve({ id: "task-1", executeAt: new Date("2026-01-02T00:00:00Z"), instruction: "a".repeat(1_000), status: "scheduled", attempt: 0 }), list: () => Promise.resolve([]), cancel: () => Promise.resolve(undefined), update: () => Promise.resolve(undefined) };
    const registry = new ToolRegistry(createScheduledTaskTools(repository, new SequenceIdGenerator(["task-1"]), () => new Date("2026-01-01T00:00:00Z")));
    const context = { agentId: "agent-a", runId: "run-1", eventId: "event-1", idempotencyKey: "limit-create" };

    await expect(registry.execute("schedule_task", { executeAt: "2026-01-02T00:00:00Z", instruction: "a".repeat(1_000) }, context, new AbortController().signal)).resolves.toMatchObject({ ok: true });
    await expect(registry.execute("schedule_task", { executeAt: "2026-01-02T00:00:00Z", instruction: "a".repeat(1_001) }, { ...context, idempotencyKey: "over-limit-create" }, new AbortController().signal)).rejects.toMatchObject({ code: "VALIDATION" });
  });

  it("FR-40: updates a Task to a recurring schedule", async () => {
    const updates: unknown[] = [];
    const repository: ScheduledTaskToolRepository = { create: () => Promise.resolve(undefined), list: () => Promise.resolve([]), cancel: () => Promise.resolve(undefined), update: (_agentId, _taskId, input) => { updates.push(input); return Promise.resolve({ id: "task-1", executeAt: input.executeAt ?? new Date("2026-01-02T00:00:00Z"), instruction: "毎日確認", status: "scheduled", attempt: 0, recurrence: input.recurrence }); } };
    const registry = new ToolRegistry(createScheduledTaskTools(repository, new SequenceIdGenerator([]), () => new Date("2026-01-01T00:00:00Z")));
    await expect(registry.execute("scheduled_task_update", { taskId: "task-1", recurrence: { frequency: "daily", time: "09:00", timeZone: "Asia/Tokyo" } }, { agentId: "agent-a", runId: "run-1", eventId: "event-1", idempotencyKey: "update-recurrence" }, new AbortController().signal)).resolves.toMatchObject({ ok: true, value: { id: "task-1" } });
    expect(updates[0]).toMatchObject({ recurrence: { frequency: "daily", time: "09:00" } });
  });

  it("FR-40: updates only an owned scheduled Task and validates the requested change", async () => {
    const updates: unknown[] = []; const repository: ScheduledTaskToolRepository = { create: () => Promise.resolve(undefined), list: () => Promise.resolve([]), cancel: () => Promise.resolve(undefined), update: (_agentId, _taskId, input) => { updates.push(input); return Promise.resolve({ id: "task-1", executeAt: new Date("2026-01-03T00:00:00Z"), instruction: "更新後の指示", status: "scheduled", attempt: 0 }); } };
    const registry = new ToolRegistry(createScheduledTaskTools(repository, new SequenceIdGenerator([]), () => new Date("2026-01-01T00:00:00Z")));
    const context = { agentId: "agent-a", runId: "run-1", eventId: "event-1", idempotencyKey: "update-1" };
    await expect(registry.execute("scheduled_task_update", { taskId: "task-1", executeAt: "2026-01-03T00:00:00Z", instruction: "更新後の指示" }, context, new AbortController().signal)).resolves.toMatchObject({ ok: true, value: { id: "task-1", instruction: "更新後の指示" } });
    expect(updates).toHaveLength(1);
    await expect(registry.execute("scheduled_task_update", { taskId: "task-1" }, { ...context, idempotencyKey: "empty" }, new AbortController().signal)).rejects.toMatchObject({ code: "VALIDATION" });
    await expect(registry.execute("scheduled_task_update", { taskId: "task-1", executeAt: "2025-01-01T00:00:00Z" }, { ...context, idempotencyKey: "past" }, new AbortController().signal)).rejects.toMatchObject({ code: "VALIDATION" });
    await expect(registry.execute("scheduled_task_update", { taskId: "task-1", instruction: "a".repeat(1_001) }, { ...context, idempotencyKey: "over-limit-update" }, new AbortController().signal)).rejects.toMatchObject({ code: "VALIDATION" });
  });
});
