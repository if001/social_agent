import { afterEach, describe, expect, it } from "vitest";

import { ToolRegistry } from "../../src/application/tool-registry.js";
import { createDeepAgentTools } from "../../src/infrastructure/agent/deep-agent-tools.js";
import { createOllamaChatModel } from "../../src/infrastructure/agent/ollama-provider.js";
import { createScheduledTaskTools } from "../../src/infrastructure/tools/scheduled-task-tools.js";

const originalFetch = globalThis.fetch;
afterEach(() => { globalThis.fetch = originalFetch; });

describe("provider-visible Tool schema", () => {
  it("sends recurrence as a nested object schema to the Ollama request", async () => {
    let body: Record<string, unknown> | undefined;
    globalThis.fetch = (async (_url: string, init: RequestInit) => {
      body = JSON.parse(String(init.body)) as Record<string, unknown>;
      return new Response(JSON.stringify({ model: "test", created_at: "2026-01-01T00:00:00Z", message: { role: "assistant", content: "ok" }, done: true }), { status: 200, headers: { "content-type": "application/json" } });
    }) as typeof fetch;
    const registry = new ToolRegistry(createScheduledTaskTools({} as never, { next: () => "id" }, () => new Date("2026-01-01T00:00:00Z")));
    const tools = createDeepAgentTools(registry, () => new Date("2026-01-01T00:00:00Z"));
    const model = createOllamaChatModel({ model: "test", baseUrl: "http://127.0.0.1:9", apiKey: "test" });
    await model.bindTools(tools as never).invoke("hello");
    const functions = body?.tools as readonly { function?: { name?: string; parameters?: { properties?: Record<string, unknown> } } }[] | undefined;
    const schedule = functions?.find((value) => value.function?.name === "schedule_task");
    const recurrence = schedule?.function?.parameters?.properties?.recurrence as { properties?: Record<string, unknown>; required?: readonly string[] } | undefined;
    expect(recurrence?.properties?.frequency).toMatchObject({ enum: ["daily", "weekly"] });
    expect(recurrence?.properties?.weekdays).toMatchObject({ minItems: 1, maxItems: 7 });
    expect(recurrence?.required).toEqual(["frequency", "time", "timeZone"]);
  });

  it("returns field-level validation details for an invalid recurrence", async () => {
    const registry = new ToolRegistry(createScheduledTaskTools({} as never, { next: () => "id" }, () => new Date("2026-01-01T00:00:00Z")));
    const [schedule] = createDeepAgentTools(registry, () => new Date("2026-01-01T00:00:00Z"));
    const context = { agentId: "a", runId: "r", eventId: "e", signal: new AbortController().signal, collector: { count: 0, executions: [] as unknown[] }, maxModelCalls: 2, maxExplorationModelCalls: 2, maxToolCalls: 2 };
    await expect(schedule?.invoke({ instruction: "test", recurrence: { daily: true } }, { context })).rejects.toThrow(/frequency|recurrence/);
  });
});
