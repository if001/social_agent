import { join } from "node:path";
import { ToolMessage } from "langchain";
import { z } from "zod";

import { ToolRegistry } from "../../src/application/tool-registry.js";
import { DeepAgentHarness, createOllamaDeepAgentInvoker, type DeepAgentInvoker } from "../../src/infrastructure/agent/deep-agent-harness.js";
import { createAgentCoreMiddleware } from "../../src/infrastructure/agent/deep-agent-middleware.js";
import { createDeepAgentTools, createDeepAgentToolRunContext, filterModelToolsAfterLimits, type DeepAgentRunTool } from "../../src/infrastructure/agent/deep-agent-tools.js";
import type { AgentCoreOutput } from "../../src/domain/contracts.js";
import { noopLogger } from "../../src/observability/logger.js";
import { createSkillTools } from "../../src/infrastructure/tools/skill-tools.js";
import { agentCoreInputFixture, fixtureInstant } from "../../src/testing/contract-fixtures.js";

const finalOutput: AgentCoreOutput = {
  desire: { focus: "the question", intention: "express" },
  action: { type: "respond", content: "The result is 42" }
};

const context = (signal: AbortSignal, maxToolCalls = 2, runId = "run-1", eventId = "event-1") => createDeepAgentToolRunContext({ agentId: "agent-a", runId, eventId, maxToolCalls, signal });

describe("ST-03 Deep Agent internal Tool Loop", () => {
  it("FR-32: returns a hallucinated Tool name as a recoverable Tool failure", async () => {
    const logs: { level: string; step: string }[] = [];
    const logger = { child: () => logger, log: (level: string, step: string) => { logs.push({ level, step }); } };
    const middleware = createAgentCoreMiddleware(new ToolRegistry([]), logger, () => new Date(fixtureInstant)) as unknown as { wrapToolCall(request: { toolCall: { id: string; name: string; args: Record<string, unknown> }; runtime: { context: ReturnType<typeof context> } }, handler: () => Promise<unknown>): Promise<unknown> };
    const runContext = context(new AbortController().signal);
    const result = await middleware.wrapToolCall({ toolCall: { id: "provider-call", name: "scheduled_task_update", args: { taskId: "missing" } }, runtime: { context: runContext } }, () => Promise.reject(new Error("must not dispatch")));
    expect(result).toBeInstanceOf(ToolMessage);
    const content = (result as ToolMessage).content; if (typeof content !== "string") throw new Error("Expected string Tool failure content");
    expect(content).toContain('"errorCode":"UNKNOWN_TOOL"');
    expect(runContext.collector.executions).toMatchObject([{ name: "scheduled_task_update", ok: false, error: "Unknown tool: scheduled_task_update" }]);
    expect(logs).toContainEqual({ level: "warn", step: "tool.completed" });
  });

  it.each(["concern_list", "concern_get", "concern_propose"])("FR-33, AC-5: refuses hidden %s in user-message even if the model calls it", async (toolName) => {
    let dispatched = 0;
    const registry = new ToolRegistry(["concern_list", "concern_get", "concern_propose"].map((name) => ({ name, description: name, schema: z.object({}), resultPolicy: { kind: "standard" as const }, execute: () => Promise.resolve({ ok: true as const }) })));
    const middleware = createAgentCoreMiddleware(registry, noopLogger, () => new Date(fixtureInstant)) as unknown as { wrapToolCall(request: { toolCall: { id: string; name: string; args: Record<string, unknown> }; runtime: { context: ReturnType<typeof context> } }, handler: () => Promise<unknown>): Promise<unknown> };
    const userContext = createDeepAgentToolRunContext({ agentId: "agent-a", runId: "hidden-run", eventId: "hidden-event", eventKind: "user-message", maxToolCalls: 2, signal: new AbortController().signal });
    const result = await middleware.wrapToolCall({ toolCall: { id: "hidden-call", name: toolName, args: {} }, runtime: { context: userContext } }, () => { dispatched += 1; return Promise.resolve({ ok: true as const }); });
    expect(result).toBeInstanceOf(ToolMessage);
    const content = (result as ToolMessage).content; if (typeof content !== "string") throw new Error("Expected string Tool failure content");
    expect(content).toContain('"errorCode":"TOOL_NOT_AVAILABLE"');
    expect(dispatched).toBe(0);
    expect(userContext.collector.executions).toMatchObject([{ name: toolName, ok: false }]);
  });

  it("FR-35, NFR-5: removes exhausted operational Tools while preserving the structured output Tool", () => {
    const tools = [{ name: "file_read" }, { name: "web_archive_read" }, { name: "web_list" }, { name: "extract-1" }];
    const operational = new Set(["file_read", "web_archive_read", "web_list"]);
    const contentRead = new Set(["file_read", "web_archive_read"]);
    expect(filterModelToolsAfterLimits(tools, operational, contentRead, false, true).map(({ name }) => name)).toEqual(["web_list", "extract-1"]);
    expect(filterModelToolsAfterLimits(tools, operational, contentRead, true, false).map(({ name }) => name)).toEqual(["extract-1"]);
  });

  it("FR-33, AC-5, FR-35, FR-39: limits user-message Tools to self_get and hides Concern Tools", async () => {
    const definitions = ["concern_list", "concern_get", "concern_due_focus", "concern_propose", "interaction_context_get", "memory_search", "relationship_search", "self_get", "web_page"].map((name) => ({ name, description: name, schema: z.object({}), resultPolicy: { kind: "standard" as const }, execute: () => Promise.resolve({ ok: true as const }) }));
    const registry = new ToolRegistry(definitions);
    const middleware = createAgentCoreMiddleware(registry, noopLogger, () => new Date(fixtureInstant)) as unknown as { wrapModelCall(request: { tools: { name: string }[]; messages: { type: string; content: string }[]; systemMessage: { content: string }; runtime: { context: ReturnType<typeof context> } }, handler: (request: { tools: { name: string }[] }) => Promise<unknown>): Promise<unknown> };
    const userContext = createDeepAgentToolRunContext({ agentId: "agent-a", runId: "user-run", eventId: "user-event", eventKind: "user-message", maxToolCalls: 10, signal: new AbortController().signal });
    let visible: string[] = [];
    await middleware.wrapModelCall({ tools: definitions.map(({ name }) => ({ name })), messages: [], systemMessage: { content: "system" }, runtime: { context: userContext } }, (request) => { visible = request.tools.map(({ name }) => name); return Promise.resolve({ content: "done" }); });
    expect(visible).toEqual(["interaction_context_get", "memory_search", "relationship_search", "self_get", "web_page"]);
    const autonomous = createDeepAgentToolRunContext({ agentId: "agent-a", runId: "auto-run", eventId: "auto-event", eventKind: "internal", maxToolCalls: 10, signal: new AbortController().signal });
    await middleware.wrapModelCall({ tools: definitions.map(({ name }) => ({ name })), messages: [], systemMessage: { content: "system" }, runtime: { context: autonomous } }, (request) => { visible = request.tools.map(({ name }) => name); return Promise.resolve({ content: "done" }); });
    expect(visible).toEqual(["concern_list", "concern_get", "concern_propose", "interaction_context_get", "memory_search", "relationship_search", "self_get", "web_page"]);
    autonomous.collector.focusConcernAcquired = true;
    await middleware.wrapModelCall({ tools: definitions.map(({ name }) => ({ name })), messages: [], systemMessage: { content: "system" }, runtime: { context: autonomous } }, (request) => { visible = request.tools.map(({ name }) => name); return Promise.resolve({ content: "done" }); });
    expect(visible).not.toContain("concern_list"); expect(visible).not.toContain("concern_get"); expect(visible).toContain("self_get");
    const due = createDeepAgentToolRunContext({ agentId: "agent-a", runId: "due-run", eventId: "due-event", eventKind: "internal", eventTargetKind: "concern-due", maxToolCalls: 10, signal: new AbortController().signal });
    await middleware.wrapModelCall({ tools: definitions.map(({ name }) => ({ name })), messages: [], systemMessage: { content: "system" }, runtime: { context: due } }, (request) => { visible = request.tools.map(({ name }) => name); return Promise.resolve({ content: "done" }); });
    expect(visible).toContain("concern_due_focus");
  });

  it("FR-12, FR-13: reserves two Tool-free calls for structured output after exploration", async () => {
    const definitions = [{ name: "lookup", description: "Lookup", schema: z.object({}), resultPolicy: { kind: "standard" as const }, execute: () => Promise.resolve({ ok: true as const }) }];
    const middleware = createAgentCoreMiddleware(new ToolRegistry(definitions), noopLogger, () => new Date(fixtureInstant)) as unknown as {
      wrapModelCall(request: { tools: { name: string }[]; messages: { type: string; content: string }[]; systemMessage: { content: string }; runtime: { context: ReturnType<typeof createDeepAgentToolRunContext> } }, handler: (request: { tools: { name: string }[] }) => Promise<unknown>): Promise<unknown>
    };
    const runContext = createDeepAgentToolRunContext({ agentId: "agent-a", runId: "reserved-final", eventId: "reserved-final-event", maxModelCalls: 4, maxExplorationModelCalls: 2, maxToolCalls: 8, signal: new AbortController().signal });
    const request = { tools: [{ name: "lookup" }], messages: [], systemMessage: { content: "system" }, runtime: { context: runContext } };
    const visible: string[][] = [];
    const handler = (effective: { tools: { name: string }[] }) => { visible.push(effective.tools.map(({ name }) => name)); return Promise.resolve({ content: "done" }); };
    await middleware.wrapModelCall(request, handler);
    await middleware.wrapModelCall(request, handler);
    await middleware.wrapModelCall(request, handler);
    await middleware.wrapModelCall(request, handler);
    expect(visible).toEqual([["lookup"], ["lookup"], [], []]);
    await expect(middleware.wrapModelCall(request, handler)).rejects.toMatchObject({ code: "VALIDATION", message: "Final structured output could not be produced within the model call limit" });
  });

  it("FR-51: can hide DeepAgent built-in file Tools for a bounded specialist", async () => {
    const middleware = createAgentCoreMiddleware(new ToolRegistry([]), noopLogger, () => new Date(fixtureInstant), { allowUnregisteredTools: false }) as unknown as {
      wrapModelCall(request: { tools: { name: string }[]; messages: { type: string; content: string }[]; systemMessage: { content: string }; runtime: { context: ReturnType<typeof createDeepAgentToolRunContext> } }, handler: (request: { tools: { name: string }[] }) => Promise<unknown>): Promise<unknown>
    };
    const runContext = createDeepAgentToolRunContext({ agentId: "agent-a", runId: "g3", eventId: "g3-event", maxToolCalls: 8, signal: new AbortController().signal });
    let visible: string[] = [];
    await middleware.wrapModelCall({ tools: [{ name: "ls" }, { name: "write_file" }, { name: "extract-1" }], messages: [], systemMessage: { content: "system" }, runtime: { context: runContext } }, (effective) => { visible = effective.tools.map(({ name }) => name); return Promise.resolve({ content: "done" }); });
    // The structured-output Tool is attached by toolStrategy, not supplied as a
    // normal DeepAgent Tool in this request.
    expect(visible).toEqual([]);
  });

  it("FR-11, FR-33, NFR-5: configures the compatibility adapter with the requested bounded Tool budget", async () => {
    let effects = 0;
    const registry = new ToolRegistry([{ name: "lookup", description: "lookup", schema: z.object({}), resultPolicy: { kind: "standard" }, execute: () => { effects += 1; return Promise.resolve({ ok: true, value: { answer: 42 } }); } }]);
    const invoker = createOllamaDeepAgentInvoker({ baseUrl: "http://unused", apiKey: "unused", model: "fake", toolRegistry: registry, agentFactory: (options) => {
      expect(options.middleware).toHaveLength(1);
      return { invoke: (_input, config) => { expect(config.context.maxToolCalls).toBe(8); return Promise.resolve({ structuredResponse: finalOutput }); } };
    } });
    await expect(invoker.invoke({ messages: [{ role: "user", content: "Look up the answer" }] }, { signal: new AbortController().signal, recursionLimit: 8, maxModelCalls: 8, agentId: "agent-a", runId: "compatibility", eventId: "event-1", maxToolCalls: 8 })).resolves.toMatchObject({ structuredResponse: finalOutput });
    expect(effects).toBe(0);
  });

  it("FR-24: keeps concern proposal Tools available after an empty concern list call", async () => {
    const registry = new ToolRegistry([
      { name: "concern_list", description: "List concerns", schema: z.object({ limit: z.number().optional() }), resultPolicy: { kind: "standard" }, execute: () => Promise.resolve({ ok: true, value: { count: 0, concerns: [] } }) },
      { name: "concern_propose", description: "Propose a concern", schema: z.object({ description: z.string() }), resultPolicy: { kind: "standard" }, execute: () => Promise.resolve({ ok: true }) }
    ]);
    let secondCallTools: string[] = [];
    const invoker = createOllamaDeepAgentInvoker({ baseUrl: "http://unused", apiKey: "unused", model: "fake", toolRegistry: registry, agentFactory: (options) => {
      const middleware = options.middleware[0] as { wrapModelCall(request: { tools: { name: string }[]; messages: { type: string; content: string }[]; systemMessage: { content: string }; runtime: { context: ReturnType<typeof context> } }, handler: (request: { tools: { name: string }[] }) => Promise<unknown>): Promise<unknown> };
      const tools = options.tools as unknown as { name: string }[];
      return { invoke: async (_input, config) => {
        const request = { tools, messages: [], systemMessage: { content: "system" }, runtime: { context: config.context } };
        await middleware.wrapModelCall(request, () => Promise.resolve({ content: "select concern" }));
        config.context.collector.count = 1;
        await middleware.wrapModelCall(request, (effective) => { secondCallTools = effective.tools.map(({ name }) => name); return Promise.resolve({ content: "propose concern" }); });
        return { structuredResponse: { desire: { focus: "新しい関心", intention: "深める" }, action: { type: "respond", content: "関心を深めたいと思っています" } } };
      } };
    } });

    await expect(invoker.invoke({ messages: [{ role: "user", content: "idle" }] }, { signal: new AbortController().signal, recursionLimit: 6, maxModelCalls: 6, agentId: "agent-a", runId: "empty-concern-run", eventId: "empty-concern-event", eventKind: "internal", maxToolCalls: 5 })).resolves.toMatchObject({ structuredResponse: { action: { type: "respond" } } });
    expect(secondCallTools).toContain("concern_propose");
    expect(secondCallTools).toContain("concern_list");
  });

  it("FR-24, FR-44: reads an empty concern list and proceeds without proposing a Concern", async () => {
    let observedExecutions: readonly { name: string }[] = [];
    const registry = new ToolRegistry([
      { name: "concern_list", description: "List concerns", schema: z.object({ limit: z.number().optional() }), resultPolicy: { kind: "standard" }, execute: () => Promise.resolve({ ok: true, value: { count: 0, concerns: [] } }) },
      { name: "concern_propose", description: "Propose a concern", schema: z.object({ description: z.string() }), resultPolicy: { kind: "standard" }, execute: () => Promise.resolve({ ok: true }) }
    ]);
    const invoker = createOllamaDeepAgentInvoker({ baseUrl: "http://unused", apiKey: "unused", model: "fake", toolRegistry: registry, agentFactory: (options) => {
      const listTool = (options.tools as unknown as { name: string; invoke(input: Record<string, unknown>, config: { context: ReturnType<typeof context> }): Promise<unknown> }[]).find(({ name }) => name === "concern_list");
      return { invoke: async (_input, config) => {
        if (listTool === undefined) throw new Error("concern_list Tool is missing");
        await listTool.invoke({ limit: 8 }, { context: config.context });
        observedExecutions = config.context.collector.executions;
        return { structuredResponse: { desire: { focus: "今の会話", intention: "応答する" }, action: { type: "respond", content: "今は新しい関心を無理に作らず、話せることがあります" } } };
      } };
    } });
    const result = await invoker.invoke({ messages: [{ role: "user", content: "idle" }] }, { signal: new AbortController().signal, recursionLimit: 6, maxModelCalls: 6, agentId: "agent-a", runId: "empty-concern-no-proposal", eventId: "empty-concern-no-proposal-event", eventKind: "internal", maxToolCalls: 5 });
    expect(result.structuredResponse).toMatchObject({ action: { type: "respond" } });
    expect(observedExecutions).toEqual(expect.arrayContaining([expect.objectContaining({ name: "concern_list" })]));
    expect(observedExecutions).not.toEqual(expect.arrayContaining([expect.objectContaining({ name: "concern_propose" })]));
  });

  it("FR-32, FR-35: allows a Tool input that was used in a prior Run", async () => {
    let executions = 0;
    const registry = new ToolRegistry([{ name: "lookup", description: "Lookup", schema: z.object({ query: z.string() }), resultPolicy: { kind: "standard" }, execute: () => { executions += 1; return Promise.resolve({ ok: true, value: {} }); } }]);
    const [lookup] = createDeepAgentTools(registry, () => new Date(fixtureInstant));
    const runContext = createDeepAgentToolRunContext({ agentId: "agent-a", runId: "new-run", eventId: "new-event", maxToolCalls: 2, signal: new AbortController().signal });
    await expect(lookup?.invoke({ query: "same" }, { context: runContext })).resolves.toContain('"ok":true');
    expect(executions).toBe(1);
    expect(runContext.collector.executions).toMatchObject([{ ok: true }]);
  });

  it("FR-32: rejects an identical Tool input repeated within the same run", async () => {
    let executions = 0;
    const registry = new ToolRegistry([{ name: "lookup", description: "Lookup", schema: z.object({ query: z.string() }), resultPolicy: { kind: "standard" }, execute: () => { executions += 1; return Promise.resolve({ ok: true, value: {} }); } }]);
    const [lookup] = createDeepAgentTools(registry, () => new Date(fixtureInstant));
    const runContext = createDeepAgentToolRunContext({ agentId: "agent-a", runId: "repeat-run", eventId: "repeat-event", maxToolCalls: 25, signal: new AbortController().signal });
    await lookup?.invoke({ query: "same" }, { context: runContext });
    await expect(lookup?.invoke({ query: "same" }, { context: runContext })).resolves.toContain('"errorCode":"REPEATED_INPUT"');
    expect(executions).toBe(1);
    expect(runContext.collector.executions.at(-1)).toMatchObject({ ok: false, error: "This exact Tool and input were already used in this Run; its result is already available" });
  });

  it("FR-68, FR-69: restricts Concern create and derive to their Event routes", async () => {
    let dispatched = 0;
    const registry = new ToolRegistry([{ name: "concern_propose", description: "Propose", schema: z.object({ operation: z.enum(["create", "derive"]), focus: z.string(), motiveKinds: z.array(z.string()) }), resultPolicy: { kind: "standard" }, execute: () => { dispatched += 1; return Promise.resolve({ ok: true, value: {} }); } }]);
    const [propose] = createDeepAgentTools(registry, () => new Date(fixtureInstant));
    const idle = createDeepAgentToolRunContext({ agentId: "agent-a", runId: "idle-route", eventId: "idle-event", eventKind: "internal", eventTargetKind: "idle", maxToolCalls: 2, signal: new AbortController().signal });
    await expect(propose?.invoke({ operation: "derive", focus: "別の問い", motiveKinds: ["verification"] }, { context: idle })).resolves.toContain('"errorCode":"CONCERN_OPERATION_NOT_ALLOWED"');
    const due = createDeepAgentToolRunContext({ agentId: "agent-a", runId: "due-route", eventId: "due-event", eventKind: "internal", eventTargetKind: "concern-due", maxToolCalls: 2, signal: new AbortController().signal });
    await expect(propose?.invoke({ operation: "create", focus: "別の関心", motiveKinds: ["curiosity"] }, { context: due })).resolves.toContain('"errorCode":"CONCERN_OPERATION_NOT_ALLOWED"');
    expect(dispatched).toBe(0);
  });

  it("FR-69: binds a concern-due derive to the Runtime focus without exposing a parent ID to the Tool input", async () => {
    const registry = new ToolRegistry([
      { name: "concern_due_focus", description: "focus", schema: z.object({ mode: z.enum(["initial", "another"]).default("initial") }), resultPolicy: { kind: "standard" }, execute: () => Promise.resolve({ ok: true, value: { concernId: "parent", evidenceMemoryIds: ["memory-parent"], concern: { focus: "記憶の変質", motiveKinds: ["curiosity"] } } }) },
      { name: "concern_propose", description: "propose", schema: z.object({ operation: z.enum(["create", "derive"]), focus: z.string(), motiveKinds: z.array(z.string()), derivationReason: z.string().optional() }).strict(), resultPolicy: { kind: "standard" }, execute: (proposal) => Promise.resolve({ ok: true, value: { queued: true, proposal } }) }
    ]);
    const [focus, propose] = createDeepAgentTools(registry, () => new Date(fixtureInstant));
    const context = createDeepAgentToolRunContext({ agentId: "agent-a", runId: "due-focus", eventId: "due-event", eventKind: "internal", eventTargetKind: "concern-due", concernDueFocusId: "parent", concernDueEvidenceMemoryIds: ["memory-parent"], maxToolCalls: 4, signal: new AbortController().signal });
    await focus?.invoke({ mode: "initial" }, { context });
    await propose?.invoke({ operation: "derive", focus: "別の検証方法", motiveKinds: ["verification"], derivationReason: "新しい経験が別の比較軸を示した" }, { context });
    expect(context.collector.executions.at(-1)?.input).not.toHaveProperty("sourceConcernId");
    expect(context.collector.executions.at(-1)?.result).toMatchObject({ proposal: { operation: "derive", sourceConcernId: "parent", evidenceMemoryIds: ["memory-parent"], derivationReason: "新しい経験が別の比較軸を示した" } });
  });

  it("FR-69: rejects a concern-due derive only when the Runtime binding is absent", async () => {
    let dispatched = 0;
    const registry = new ToolRegistry([{ name: "concern_propose", description: "propose", schema: z.object({ operation: z.enum(["create", "derive"]), focus: z.string(), motiveKinds: z.array(z.string()) }).strict(), resultPolicy: { kind: "standard" }, execute: () => { dispatched += 1; return Promise.resolve({ ok: true, value: {} }); } }]);
    const [propose] = createDeepAgentTools(registry, () => new Date(fixtureInstant));
    const context = createDeepAgentToolRunContext({ agentId: "agent-a", runId: "due-no-focus", eventId: "due-event", eventKind: "internal", eventTargetKind: "concern-due", maxToolCalls: 2, signal: new AbortController().signal });
    await expect(propose?.invoke({ operation: "derive", focus: "別の検証方法", motiveKinds: ["verification"] }, { context })).resolves.toContain('"errorCode":"CONCERN_DUE_BINDING_MISSING"');
    expect(dispatched).toBe(0);
    expect(context.collector.executions.at(-1)).toMatchObject({ ok: false, error: "Runtime did not bind a Focus Concern for this concern-due Event" });
  });

  it("FR-69: carries the Runtime-resolved parent into the committed proposal without requiring concern_due_focus", async () => {
    const registry = new ToolRegistry([
      { name: "concern_due_focus", description: "focus", schema: z.object({}).strict(), resultPolicy: { kind: "standard" }, execute: () => Promise.resolve({ ok: true, value: { concernId: "parent", evidenceMemoryIds: ["memory-parent"], concern: { focus: "記憶の変質", motiveKinds: ["curiosity"] } } }) },
      { name: "concern_propose", description: "propose", schema: z.object({ operation: z.enum(["create", "derive"]), focus: z.string(), motiveKinds: z.array(z.string()), derivationReason: z.string().optional() }).strict(), resultPolicy: { kind: "standard" }, execute: (proposal) => Promise.resolve({ ok: true, value: { queued: true, proposal } }) }
    ]);
    const invoker: DeepAgentInvoker = { invoke: async (_input, options) => {
      const context = createDeepAgentToolRunContext(options);
      const [, propose] = createDeepAgentTools(registry, () => new Date(fixtureInstant));
      await propose?.invoke({ operation: "derive", focus: "別の検証方法", motiveKinds: ["verification"], derivationReason: "新しい経験が別の比較軸を示した" }, { context });
      return { structuredResponse: finalOutput, toolExecutions: context.collector.executions };
    } };
    const input = agentCoreInputFixture();
    input.observation = { eventId: input.run.eventId, summary: "新しい経験", facts: [], observedAt: fixtureInstant, content: { targetKind: "concern-due", focusConcernId: "parent", evidenceMemoryIds: ["memory-parent"] } };
    input.availableTools = [
      { name: "concern_due_focus", description: "focus", inputSchema: {} },
      { name: "concern_propose", description: "propose", inputSchema: {} }
    ];
    const result = await new DeepAgentHarness({ invoker, registeredToolNames: new Set(["concern_due_focus", "concern_propose"]) }).run(input, new AbortController().signal);
    expect(result.concernProposals).toEqual([expect.objectContaining({ operation: "derive", sourceConcernId: "parent", evidenceMemoryIds: ["memory-parent"], derivationReason: "新しい経験が別の比較軸を示した", focus: "別の検証方法" })]);
  });

  it("FR-4, FR-39: can choose a Tool on autonomy review from Self, Concern, and Memory", async () => {
    const registry = new ToolRegistry([{ name: "lookup", description: "Search a topic", schema: z.object({ query: z.string() }), resultPolicy: { kind: "standard" }, execute: ({ query }: { query: string }) => Promise.resolve({ ok: true, value: { query, finding: "new evidence" } }) }]);
    const invoker: DeepAgentInvoker = { invoke: async (modelInput, options) => {
      const prompt = modelInput.messages[0]?.content ?? "";
      expect(prompt).toContain("autonomy-review"); expect(prompt).not.toContain("concernSummary"); expect(prompt).not.toContain("Understand HNSW tradeoffs"); expect(prompt).not.toContain("Previous index research");
      const runContext = context(options.signal, options.maxToolCalls, options.runId, options.eventId);
      const [lookup] = createDeepAgentTools(registry, () => new Date(fixtureInstant));
      await lookup?.invoke({ query: "HNSW tradeoffs" }, { context: runContext });
      return { structuredResponse: finalOutput, toolExecutions: runContext.collector.executions };
    } };
    const input = agentCoreInputFixture(); input.observation = { eventId: input.run.eventId, summary: "Autonomy review", facts: ["No user request"], observedAt: fixtureInstant, content: { targetKind: "autonomy-review", schedulerGenerated: true } }; input.state = { ...input.state, concerns: [{ id: "concern-hnsw", focus: "HNSW tradeoffs", motiveKinds: ["curiosity"], status: "active" }] }; input.memories = [{ id: "memory-index", agentId: input.run.agentId, kind: "episodic", content: "Previous index research", occurredAt: fixtureInstant, createdAt: fixtureInstant, relatedSubjectIds: [], importance: "Unresolved", retrievalPriority: "normal", evidenceEventIds: [input.run.eventId] }]; input.availableTools = [{ name: "lookup", description: "Search a topic", inputSchema: {} }];
    const result = await new DeepAgentHarness({ invoker, registeredToolNames: new Set(["lookup"]) }).run(input, new AbortController().signal);
    expect(result.toolExecutions).toHaveLength(1);
  });

  it("FR-4, FR-36: returns Tool results to reasoning and exposes the observed execution with the final Action", async () => {
    const registry = new ToolRegistry([{ name: "lookup", description: "Look up a value", schema: z.object({ query: z.string() }), resultPolicy: { kind: "standard" }, execute: (_input, executionContext) => Promise.resolve({ ok: true, value: { answer: 42, idempotencyKey: executionContext.idempotencyKey } }) }]);
    const invoker: DeepAgentInvoker = { invoke: async (_input, options) => {
      const runContext = context(options.signal, options.maxToolCalls, options.runId, options.eventId);
      const [lookup] = createDeepAgentTools(registry, () => new Date(fixtureInstant));
      const result = await lookup?.invoke({ query: "answer" }, { context: runContext });
      expect(String(result)).toContain("42");
      return { structuredResponse: finalOutput, toolExecutions: runContext.collector.executions };
    } };
    const input = agentCoreInputFixture(); input.availableTools = [{ name: "lookup", description: "Look up a value", inputSchema: {} }];
    const result = await new DeepAgentHarness({ invoker, registeredToolNames: new Set(["lookup"]) }).run(input, new AbortController().signal);
    expect(result.output.action).toEqual({ type: "respond", content: "The result is 42" });
    expect(result.toolExecutions).toEqual([{ callId: "tool-1", runId: "run-1", eventId: "event-1", name: "lookup", input: { query: "answer" }, ok: true, result: { answer: 42, idempotencyKey: "run-1:tool-1" }, startedAt: fixtureInstant, finishedAt: fixtureInstant }]);
  });

  it("FR-36: returns Tool failures to reasoning and records them", async () => {
    const registry = new ToolRegistry([{ name: "lookup", description: "Fails", schema: z.object({}), resultPolicy: { kind: "standard" }, execute: () => Promise.reject(new Error("service unavailable")) }]);
    const runContext = context(new AbortController().signal); const [lookup] = createDeepAgentTools(registry, () => new Date(fixtureInstant));
    await expect(lookup?.invoke({}, { context: runContext })).resolves.toContain("service unavailable");
    expect(runContext.collector.executions[0]).toMatchObject({ ok: false, error: "service unavailable", runId: "run-1", eventId: "event-1" });
  });

  it("FR-32, NFR-5: returns an actionable Tool failure at the call limit before another side effect", async () => {
    let sideEffects = 0;
    const registry = new ToolRegistry([{ name: "write", description: "Writes", schema: z.object({}), resultPolicy: { kind: "standard" }, execute: () => { sideEffects += 1; return Promise.resolve({ ok: true }); } }]);
    const runContext = context(new AbortController().signal, 1); const [write] = createDeepAgentTools(registry, () => new Date(fixtureInstant));
    await write?.invoke({}, { context: runContext });
    await expect(write?.invoke({}, { context: runContext })).resolves.toContain("TOOL_CALL_LIMIT_REACHED");
    expect(sideEffects).toBe(1);
    expect(runContext.collector.executions.at(-1)).toMatchObject({ ok: false, error: "Tool call limit reached. No more Tools can be used for this task." });
  });

  it("FR-37, NFR-5: bounds cumulative content-read text within one Deep Agent run", async () => {
    let reads = 0;
    const contentPolicy = { kind: "content-read" as const, defaultRequestCharacters: 2_000, runCharacterBudget: 6_000 };
    const registry = new ToolRegistry([
      { name: "web_archive_read", description: "Read archive", schema: z.object({ snapshotId: z.string() }), resultPolicy: contentPolicy, execute: () => { reads += 1; return Promise.resolve({ ok: true, value: { text: "x".repeat(2_000) } }); } },
      { name: "file_read", description: "Read file", schema: z.object({ path: z.string() }), resultPolicy: contentPolicy, execute: () => { reads += 1; return Promise.resolve({ ok: true, value: { content: "x".repeat(2_000) } }); } }
    ]);
    const runContext = context(new AbortController().signal, 8); const [read, fileRead] = createDeepAgentTools(registry, () => new Date(fixtureInstant));
    if (read === undefined || fileRead === undefined) throw new Error("content readers were not registered");
    const results = await Promise.all([read.invoke({ snapshotId: "one" }, { context: runContext }), fileRead.invoke({ path: "two" }, { context: runContext }), read.invoke({ snapshotId: "three" }, { context: runContext }), fileRead.invoke({ path: "four" }, { context: runContext })]);
    expect(results.filter((result) => String(result).includes("Content read limit reached"))).toHaveLength(1);
    expect(results.at(-1)).toContain('"errorCode":"CONTENT_READ_LIMIT_REACHED"');
    expect(results.at(-1)).not.toContain("run");
    expect(results.at(-1)).not.toContain("6000");
    expect(reads).toBe(3); expect(runContext.collector.contentReadCharacters).toBe(6_000); expect(runContext.collector.contentReadReservedCharacters).toBe(6_000); expect(runContext.collector.executions.some(({ ok }) => !ok)).toBe(true);
  });

  it("FR-37, NFR-5: isolates skill reads from the content-read budget", async () => {
    const contentPolicy = { kind: "content-read" as const, defaultRequestCharacters: 2_000, runCharacterBudget: 6_000 };
    const registry = new ToolRegistry([
      ...createSkillTools({ skillsRoot: join(process.cwd(), "skills") }),
      { name: "file_read", description: "Read file", schema: z.object({ path: z.string() }), resultPolicy: contentPolicy, execute: () => Promise.resolve({ ok: true, value: { content: "x".repeat(2_000) } }) }
    ]);
    const runContext = context(new AbortController().signal, 8); const [skillRead, fileRead] = createDeepAgentTools(registry, () => new Date(fixtureInstant));
    if (skillRead === undefined || fileRead === undefined) throw new Error("tools were not registered");
    await skillRead.invoke({ name: "user-message" }, { context: runContext });
    await skillRead.invoke({ name: "idle" }, { context: runContext });
    const result = await fileRead.invoke({ path: "note" }, { context: runContext });
    expect(result).not.toContain("CONTENT_READ_LIMIT_REACHED");
    expect(runContext.collector.skillReadReservedCharacters).toBe(2_400);
    expect(runContext.collector.contentReadReservedCharacters).toBe(2_000);
    expect(runContext.collector.contentReadLimitReached).toBe(false);
  });

  it("NFR-5: does not start a Tool after cancellation", async () => {
    let called = false;
    const controller = new AbortController(); controller.abort();
    const registry = new ToolRegistry([{ name: "write", description: "Writes", schema: z.object({}), resultPolicy: { kind: "standard" }, execute: () => { called = true; return Promise.resolve({ ok: true }); } }]);
    const runContext = context(controller.signal); const [write] = createDeepAgentTools(registry, () => new Date(fixtureInstant));
    await expect(write?.invoke({}, { context: runContext })).rejects.toMatchObject({ code: "ABORTED" });
    expect(called).toBe(false);
    expect(runContext.collector.executions[0]).toMatchObject({ ok: false, error: "Tool execution aborted" });
  });

  it("NFR-1: keeps Tool execution context isolated across concurrent runs on one Agent", async () => {
    let creations = 0;
    const registry = new ToolRegistry([{ name: "lookup", description: "Lookup", schema: z.object({ query: z.string() }), resultPolicy: { kind: "standard" }, execute: async ({ query }: { query: string }, executionContext) => {
      await Promise.resolve(); return { ok: true, value: { query, runId: executionContext.runId, eventId: executionContext.eventId } };
    } }]);
    const invoker = createOllamaDeepAgentInvoker({ baseUrl: "https://ollama.example", apiKey: "secret", model: "model", toolRegistry: registry, now: () => new Date(fixtureInstant), agentFactory: (factoryOptions) => {
      creations += 1; const [lookup] = factoryOptions.tools as readonly DeepAgentRunTool[];
      return { invoke: async (input, invokeOptions) => {
        const prompt = input.messages[0]?.content ?? ""; const query = prompt.includes("first") ? "first" : "second";
        await lookup?.invoke({ query }, { context: invokeOptions.context });
        return { structuredResponse: finalOutput, messages: input.messages };
      } };
    } });
    const base = { signal: new AbortController().signal, recursionLimit: 4, maxModelCalls: 4, agentId: "agent-a", maxToolCalls: 2 };
    const [first, second] = await Promise.all([
      invoker.invoke({ messages: [{ role: "user", content: "first" }] }, { ...base, runId: "run-1", eventId: "event-1" }),
      invoker.invoke({ messages: [{ role: "user", content: "second" }] }, { ...base, runId: "run-2", eventId: "event-2" })
    ]);
    expect(creations).toBe(1);
    expect(first.toolExecutions?.[0]).toMatchObject({ runId: "run-1", eventId: "event-1", input: { query: "first" }, result: { runId: "run-1", eventId: "event-1" } });
    expect(second.toolExecutions?.[0]).toMatchObject({ runId: "run-2", eventId: "event-2", input: { query: "second" }, result: { runId: "run-2", eventId: "event-2" } });
  });
});
