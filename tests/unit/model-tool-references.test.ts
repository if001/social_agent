import { describe, expect, it } from "vitest";
import { z } from "zod";

import { ToolRegistry } from "../../src/application/tool-registry.js";
import { projectToolResultForModel } from "../../src/infrastructure/agent/tool-result-model-view.js";
import { createAgentContextTools, type AgentContextToolRepository } from "../../src/infrastructure/tools/agent-context-tools.js";
import { createScheduledTaskTools, type ScheduledTaskToolRepository } from "../../src/infrastructure/tools/scheduled-task-tools.js";
import { createWebTools } from "../../src/infrastructure/tools/web-tools.js";
import { SequenceIdGenerator } from "../../src/infrastructure/system.js";

function propertyNames(value: unknown, names = new Set<string>()): ReadonlySet<string> {
  if (Array.isArray(value)) { for (const item of value) propertyNames(item, names); return names; }
  if (typeof value !== "object" || value === null) return names;
  for (const [key, nested] of Object.entries(value)) { names.add(key); propertyNames(nested, names); }
  return names;
}

describe("model tool references", () => {
  it("FR-77: does not expose persistent record IDs except runtime-issued task/snapshot references", () => {
    const tools = [
      ...createAgentContextTools({} as AgentContextToolRepository),
      ...createScheduledTaskTools({} as ScheduledTaskToolRepository, new SequenceIdGenerator([]), () => new Date("2026-01-01T00:00:00Z")),
      ...createWebTools("http://127.0.0.1:65535", { archive: {} as never })
    ];
    const registry = new ToolRegistry(tools);
    const definitions = registry.definitions();
    expect(definitions.map(({ name }) => name)).not.toContain("event_tool_results_get");
    const forbidden = ["id", "eventId", "event_id", "eventIds", "sourceEventId", "memoryId", "concernId", "runId", "subjectId", "discordId", "actorId", "evidenceEventIds", "evidenceMemoryIds", "cursor"];
    for (const definition of definitions) {
      const properties = propertyNames(definition.inputSchema);
      for (const name of forbidden) expect(properties.has(name), `${definition.name} exposes ${name}`).toBe(false);
    }
  });

  it("FR-77: strips nested persistent IDs from Tool result model views", () => {
    const registry = new ToolRegistry([{ name: "lookup", description: "lookup", schema: z.object({}), resultPolicy: { kind: "standard", modelView: (value) => value }, execute: () => Promise.resolve({ ok: true }) }]);
    const projected = projectToolResultForModel("lookup", { id: "memory-secret-1", nested: { memoryId: "memory-secret-2", cursor: "cursor-1", summary: "残す" } }, registry, "immediate");
    expect(projected).toContain("残す");
    expect(projected).not.toContain("memory-secret-1");
    expect(projected).not.toContain("memory-secret-2");
    expect(projected).not.toContain("cursor-1");
  });

  it("FR-77: retains the runtime-issued task and snapshot references required to continue a tool flow", () => {
    const registry = new ToolRegistry([
      ...createScheduledTaskTools({} as ScheduledTaskToolRepository, new SequenceIdGenerator([]), () => new Date("2026-01-01T00:00:00Z")),
      ...createWebTools("http://127.0.0.1:65535", { archive: {} as never })
    ]);
    const definitions = registry.definitions();
    expect(propertyNames(definitions.find(({ name }) => name === "scheduled_task_cancel")?.inputSchema).has("taskId")).toBe(true);
    expect(propertyNames(definitions.find(({ name }) => name === "scheduled_task_update")?.inputSchema).has("taskId")).toBe(true);
    expect(propertyNames(definitions.find(({ name }) => name === "web_archive_read")?.inputSchema).has("snapshotId")).toBe(true);
  });
});
