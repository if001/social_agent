import { Scheduler, type ScheduledTarget } from "../../src/application/scheduler.js";
import { ProcessLifecycle } from "../../src/bootstrap/lifecycle.js";
import { FixedClock, SequenceIdGenerator } from "../../src/infrastructure/system.js";
import type { DomainEvent } from "../../src/domain/contracts.js";

describe("Scheduler", () => {
  const target: ScheduledTarget = { id: "idle:agent-a", agentId: "agent-a", kind: "idle", reason: "Due" };
  const timings = { autonomyReviewIntervalMs: 60_000, stateReviewIntervalMs: 86_400_000 };
  const setup = (action: { type: "no-external-action"; reason: string } | { type: "respond"; content: string }, replyContext?: Readonly<Record<string, unknown>>) => {
    const lifecycle = new ProcessLifecycle(); lifecycle.transition("ready"); const events: DomainEvent[] = []; let claimed = false; const completions: (Date | null)[] = [];
    const repository = { claimDue: () => { if (claimed) return Promise.resolve([]); claimed = true; return Promise.resolve([target]); }, complete: (_target: ScheduledTarget, next: Date | null) => { completions.push(next); return Promise.resolve(); }, release: () => Promise.resolve() };
    const scheduler = new Scheduler({ repository, runtime: { process: (event) => { events.push(event); return Promise.resolve(action); } }, clock: new FixedClock(new Date("2026-01-01T00:00:00Z")), ids: new SequenceIdGenerator(["event", "output"]), lifecycle, defaultDestination: () => "terminal", ...(replyContext === undefined ? {} : { defaultReplyContext: () => replyContext }), ...timings });
    return { scheduler, lifecycle, events, completions };
  };

  it("FR-39, NFR-6: runs due targets once and does not queue internal events", async () => {
    const value = setup({ type: "no-external-action", reason: "Nothing needed" });
    await expect(value.scheduler.tick(new AbortController().signal)).resolves.toBe(1); await expect(value.scheduler.tick(new AbortController().signal)).resolves.toBe(0);
    expect(value.completions[0]?.toISOString()).toBe("2026-01-01T00:01:00.000Z");
  });
  it("FR-45, AC-7: reschedules idle at the autonomy interval after either Action", async () => {
    for (const action of [
      { type: "no-external-action" as const, reason: "今は発話しない" },
      { type: "respond" as const, content: "今は具体的な実行がない" }
    ]) {
      const value = setup(action);
      await expect(value.scheduler.tick(new AbortController().signal)).resolves.toBe(1);
      expect(value.completions[0]?.toISOString()).toBe("2026-01-01T00:01:00.000Z");
    }
  });

  it("FR-45: suppresses idle Events during configured quiet hours", async () => {
    const lifecycle = new ProcessLifecycle(); lifecycle.transition("ready"); let runtimeCalls = 0; const completions: (Date | null)[] = [];
    const scheduler = new Scheduler({ repository: { claimDue: () => Promise.resolve([target]), complete: (_target, next) => { completions.push(next); return Promise.resolve(); }, release: () => Promise.resolve() }, runtime: { process: () => { runtimeCalls += 1; return Promise.resolve({ type: "respond", content: "unexpected" }); } }, clock: new FixedClock(new Date("2026-01-01T14:30:00Z")), ids: new SequenceIdGenerator(["event"]), lifecycle, defaultDestination: () => "terminal", idleQuietHours: { startMinutes: 23 * 60, endMinutes: 7 * 60, timeZone: "Asia/Tokyo" }, ...timings });
    await expect(scheduler.tick(new AbortController().signal)).resolves.toBe(1);
    expect(runtimeCalls).toBe(0);
    expect(completions[0]?.toISOString()).toBe("2026-01-01T22:00:00.000Z");
  });

  it("FR-39: passes the resolved destination and reply context to Runtime", async () => {
    const value = setup({ type: "respond", content: "An autonomous update" }, { channelId: "discord-channel" }); await value.scheduler.tick(new AbortController().signal);
    expect(value.events).toHaveLength(1); expect(value.events[0]).toMatchObject({ payload: { destination: "terminal", replyContext: { channelId: "discord-channel" } } }); expect(value.completions[0]?.toISOString()).toBe("2026-01-01T00:01:00.000Z");
  });
  it("NFR-6: starts no work while stopping", async () => {
    const stopped = setup({ type: "no-external-action", reason: "No" }); stopped.lifecycle.transition("stopping"); await expect(stopped.scheduler.tick(new AbortController().signal)).resolves.toBe(0);
  });
  it("FR-26, FR-39: runs a bounded idle Event", async () => {
    const lifecycle = new ProcessLifecycle(); lifecycle.transition("ready"); const events: DomainEvent[] = []; const completions: (Date | null)[] = [];
    const review: ScheduledTarget = { id: "idle:agent-a", agentId: "agent-a", kind: "idle", reason: "No activity during the configured interval" };
    const scheduler = new Scheduler({ repository: { claimDue: () => Promise.resolve([review]), complete: (_target, next) => { completions.push(next); return Promise.resolve(); }, release: () => Promise.resolve() }, runtime: { process: (event) => { events.push(event); return Promise.resolve({ type: "respond", content: "Internal result" }); } }, clock: new FixedClock(new Date("2026-01-01T00:00:00Z")), ids: new SequenceIdGenerator(["event"]), lifecycle, defaultDestination: () => undefined, ...timings });
    await scheduler.tick(new AbortController().signal);
    expect(events).toHaveLength(1); expect(events[0]).toMatchObject({ payload: { targetKind: "idle", schedulerGenerated: true } }); expect(events[0]?.payload.explorationCandidates).toBeUndefined();
    expect(completions[0]?.toISOString()).toBe("2026-01-01T00:01:00.000Z");
  });
  it("FR-68: adds a random bounded catalog sample to concern formation Events", async () => {
    const lifecycle = new ProcessLifecycle(); lifecycle.transition("ready"); const events: DomainEvent[] = [];
    const formation: ScheduledTarget = { id: "concern-formation:agent-a", agentId: "agent-a", kind: "concern-formation", reason: "Explore" };
    const scheduler = new Scheduler({ repository: { claimDue: () => Promise.resolve([formation]), complete: () => Promise.resolve(), release: () => Promise.resolve() }, runtime: { process: (event) => { events.push(event); return Promise.resolve({ type: "no-external-action", reason: "formed" }); } }, clock: new FixedClock(new Date("2026-01-01T00:00:00Z")), ids: new SequenceIdGenerator(["event"]), lifecycle, defaultDestination: () => "terminal", explorationDomains: ["a", "b", "c", "d", "e"], random: () => 0, ...timings });
    await scheduler.tick(new AbortController().signal);
    expect(events[0]?.payload).toMatchObject({ explorationCandidates: ["b", "c", "d", "e", "a"] });
  });
  it("FR-68: runs concern formation on its own interval with exploration candidates", async () => {
    const lifecycle = new ProcessLifecycle(); lifecycle.transition("ready"); const events: DomainEvent[] = []; const completions: (Date | null)[] = [];
    const formation: ScheduledTarget = { id: "concern-formation:agent-a", agentId: "agent-a", kind: "concern-formation", reason: "関心地図を形成する" };
    const scheduler = new Scheduler({ repository: { claimDue: () => Promise.resolve([formation]), complete: (_target, next) => { completions.push(next); return Promise.resolve(); }, release: () => Promise.resolve() }, runtime: { process: (event) => { events.push(event); return Promise.resolve({ type: "no-external-action", reason: "Concernを形成した" }); } }, clock: new FixedClock(new Date("2026-01-01T00:00:00Z")), ids: new SequenceIdGenerator(["event"]), lifecycle, defaultDestination: () => "terminal", explorationDomains: ["a", "b"], random: () => 0, concernFormationIntervalMs: 120_000, ...timings });
    await scheduler.tick(new AbortController().signal);
    expect(events[0]).toMatchObject({ kind: "internal", payload: { targetKind: "concern-formation", schedulerGenerated: true, explorationCandidates: ["b", "a"] } });
    expect(completions[0]?.toISOString()).toBe("2026-01-01T00:02:00.000Z");
  });
  it("FR-24, FR-25: consumes a due Concern without installing a fixed periodic schedule", async () => {
    const lifecycle = new ProcessLifecycle(); lifecycle.transition("ready"); const completions: (Date | null)[] = [];
    const motive: ScheduledTarget = { id: "concern-due:agent-a:c1", agentId: "agent-a", kind: "concern-due", reason: "新しい経験", batchIds: ["batch-1"], focusConcernId: "c1", focusConcern: { focus: "展示の現況", motiveKinds: ["curiosity"] }, evidenceMemoryIds: ["memory-1"], experienceSummaries: ["新しい経験"] };
    const scheduler = new Scheduler({ repository: { claimDue: () => Promise.resolve([motive]), complete: (_target, next) => { completions.push(next); return Promise.resolve(); }, release: () => Promise.resolve() }, runtime: { process: () => Promise.resolve({ type: "no-external-action", reason: "今は行動しない" }) }, clock: new FixedClock(new Date("2026-01-01T00:00:00Z")), ids: new SequenceIdGenerator(["event"]), lifecycle, defaultDestination: () => undefined, ...timings });
    await scheduler.tick(new AbortController().signal);
    expect(completions).toEqual([null]);
  });
  it("FR-41: runs Reflection as maintenance without invoking the action Runtime", async () => {
    const lifecycle = new ProcessLifecycle(); lifecycle.transition("ready"); let runtimeCalls = 0; const reflections: string[] = []; const completions: (Date | null)[] = [];
    const reflection: ScheduledTarget = { id: "reflection:agent-a", agentId: "agent-a", kind: "reflection", reason: "経験を統合する" };
    const scheduler = new Scheduler({ repository: { claimDue: () => Promise.resolve([reflection]), complete: (_target, next) => { completions.push(next); return Promise.resolve(); }, release: () => Promise.resolve() }, runtime: { process: () => { runtimeCalls += 1; return Promise.resolve({ type: "respond", content: "unexpected" }); } }, reflection: { process: (id) => { reflections.push(id); return Promise.resolve(undefined); } }, clock: new FixedClock(new Date("2026-01-01T00:00:00Z")), ids: new SequenceIdGenerator(["reflection-event"]), lifecycle, defaultDestination: () => "terminal", ...timings });
    await expect(scheduler.tick(new AbortController().signal)).resolves.toBe(1);
    expect(runtimeCalls).toBe(0); expect(reflections).toEqual(["reflection-event"]); expect(completions[0]?.toISOString()).toBe("2026-01-02T00:00:00.000Z");
  });
  it("FR-90: runs person review without the action Runtime and passes only person targets", async () => {
    const lifecycle = new ProcessLifecycle(); lifecycle.transition("ready"); let runtimeCalls = 0; const processes: { id: string; targets: readonly string[] | undefined }[] = []; const completions: (Date | null)[] = [];
    const target: ScheduledTarget = { id: "person-review:agent-a", agentId: "agent-a", kind: "person-review", reason: "会話の区切り" };
    const scheduler = new Scheduler({ repository: { claimDue: () => Promise.resolve([target]), complete: (_target, next) => { completions.push(next); return Promise.resolve(); }, release: () => Promise.resolve() }, runtime: { process: () => { runtimeCalls += 1; return Promise.resolve({ type: "respond", content: "unexpected" }); } }, reflection: { process: (id, _agentId, _signal, targets) => { processes.push({ id, targets }); return Promise.resolve(undefined); } }, clock: new FixedClock(new Date("2026-01-01T00:00:00Z")), ids: new SequenceIdGenerator(["review-event"]), lifecycle, defaultDestination: () => "terminal", ...timings, personReviewQuietMs: 600_000 });
    await scheduler.tick(new AbortController().signal);
    expect(runtimeCalls).toBe(0);
    expect(processes).toEqual([{ id: "person-review:review-event", targets: ["person-basic", "relationship"] }]);
    expect(completions[0]?.toISOString()).toBe("2026-01-01T00:10:00.000Z");
  });
  it("FR-40: executes a Scheduled Task only through a System Event", async () => {
    const lifecycle = new ProcessLifecycle(); lifecycle.transition("ready"); const events: { kind: string; payload: Record<string, unknown> }[] = []; let completed = 0;
    const task: ScheduledTarget = { id: "task-1", agentId: "agent-a", kind: "scheduled-task", reason: "約束", instruction: "調査結果を知らせる" };
    const scheduler = new Scheduler({ repository: { claimDue: () => Promise.resolve([task]), complete: () => { completed += 1; return Promise.resolve(); }, release: () => Promise.resolve() }, runtime: { process: (event) => { events.push(event); return Promise.resolve({ type: "respond", content: "結果" }); } }, clock: new FixedClock(new Date("2026-01-01T00:00:00Z")), ids: new SequenceIdGenerator(["event"]), lifecycle, defaultDestination: () => "terminal", ...timings });
    await scheduler.tick(new AbortController().signal);
    expect(events).toHaveLength(1); expect(events[0]).toMatchObject({ kind: "system", payload: { targetId: "task-1", targetKind: "scheduled-task", reason: "Scheduled Taskの実行時刻が到来した", triggerReason: "約束", schedulerGenerated: true, instruction: "調査結果を知らせる", destination: "terminal" } });
    expect(completed).toBe(1);
  });
});
