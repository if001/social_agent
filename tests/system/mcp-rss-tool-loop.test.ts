import { describe, expect, it } from "vitest";

import { ToolRegistry } from "../../src/application/tool-registry.js";
import { DeepAgentHarness, type DeepAgentInvoker } from "../../src/infrastructure/agent/deep-agent-harness.js";
import { projectToolResultForModel } from "../../src/infrastructure/agent/tool-result-model-view.js";
import { createDeepAgentToolRunContext, createDeepAgentTools } from "../../src/infrastructure/agent/deep-agent-tools.js";
import { noopLogger } from "../../src/observability/logger.js";
import { agentCoreInputFixture } from "../../src/testing/contract-fixtures.js";
import type { FeedTransport } from "../../src/infrastructure/tools/feed-tools.js";
import { createFeedTools } from "../../src/infrastructure/tools/feed-tools.js";
import type { McpFetch } from "../../src/infrastructure/tools/mcp-client.js";
import { createMcpTools, mcpDescriptorSha256, mcpToolAlias } from "../../src/infrastructure/tools/mcp-tools.js";
import { ModelResultBudget } from "../../src/infrastructure/tools/model-result-budget.js";

const search = { name: "search", description: "Search one Collection", inputSchema: { type: "object", properties: { q: { type: "string" } }, required: ["q"], additionalProperties: false } };
const feedUrl = "https://feeds.example.test/rss";
const rss = `<rss version="2.0"><channel><title>Loop Feed</title><link>https://feeds.example.test</link><description>d</description><item><title>Loop Article</title><link>https://example.test/loop</link><description>Loop summary</description></item></channel></rss>`;

describe("MCP/RSS Deep Agent Tool Loop", () => {
  it("FR-132, FR-133, AC-41, AC-42: records both external Tool results through the standard Deep Agent loop", async () => {
    const server = { id: "stub", enabled: true, transport: "streamable-http" as const, url: "https://mcp.test/rpc", authorizationToken: "loop-token", allowedTools: [{ name: "search", approvedDescriptorSha256: mcpDescriptorSha256(search), resultPolicy: "standard" as const, experienceEvidence: true }], allowedContexts: ["agent-core" as const], connectTimeoutMs: 1_000, discoveryTimeoutMs: 1_000, maxDiscoveryPages: 5, maxDiscoveryResponseBytes: 100_000, maxDiscoveryTotalBytes: 200_000, maxDiscoveredTools: 20, maxTools: 8, maxDescriptorCharacters: 8_000, maxModelResultCharacters: 2_000, maxCallsPerRun: 5, timeoutMs: 1_000, maxResponseBytes: 100_000 };
    const fetcher: McpFetch = (_input, init) => {
      if (typeof init?.body !== "string") throw new Error("expected a string request body");
      const request = JSON.parse(init.body) as { id?: number; method: string };
      if (request.method === "initialize") return Promise.resolve(new Response(JSON.stringify({ jsonrpc: "2.0", id: request.id, result: { protocolVersion: "2025-11-25", capabilities: { tools: {} }, serverInfo: {} } }), { status: 200, headers: { "content-type": "application/json" } }));
      if (request.method === "notifications/initialized") return Promise.resolve(new Response(null, { status: 202 }));
      if (request.method === "tools/list") return Promise.resolve(new Response(JSON.stringify({ jsonrpc: "2.0", id: request.id, result: { tools: [search] } }), { status: 200, headers: { "content-type": "application/json" } }));
      if (request.method === "tools/call") return Promise.resolve(new Response(JSON.stringify({ jsonrpc: "2.0", id: request.id, result: { content: [{ type: "text", text: "loop MCP finding" }] } }), { status: 200, headers: { "content-type": "application/json" } }));
      throw new Error("unexpected MCP method");
    };
    const transport: FeedTransport = () => Promise.resolve({ status: 200, body: rss });
    const budget = new ModelResultBudget(6_000);
    const registry = new ToolRegistry([...await createMcpTools({ startupBudgetMs: 1_000, maxRunModelResultCharacters: 6_000, maxTotalTools: 16, maxTotalDescriptorCharacters: 16_000, servers: [server] }, { fetcher, resultBudget: budget }), ...createFeedTools({ feedUrls: [feedUrl], maxResponseBytes: 10_000, transport, resultBudget: budget })]);
    const finalAction = { action: { type: "respond" as const, content: "外部Toolの結果を確認したうえで応答する" } };
    const invoker: DeepAgentInvoker = { invoke: async (_modelInput, options) => {
      const runContext = createDeepAgentToolRunContext({ agentId: options.agentId, runId: options.runId, eventId: options.eventId, maxToolCalls: options.maxToolCalls, signal: options.signal });
      const runTools = createDeepAgentTools(registry, () => new Date("2026-12-30T00:00:00Z"), noopLogger, (name, value) => projectToolResultForModel(name, value, registry, "immediate"));
      const names = registry.definitions().map(({ name }) => name);
      const feedTool = runTools[names.indexOf("feed_read")]; const mcpTool = runTools[names.indexOf(mcpToolAlias("stub", "search"))];
      if (feedTool === undefined || mcpTool === undefined) throw new Error("external tools were not exposed to the model loop");
      expect(String(await feedTool.invoke({ url: feedUrl, limit: 1 }, { context: runContext }))).toContain("Loop Feed");
      expect(String(await mcpTool.invoke({ q: "topic" }, { context: runContext }))).toContain("TOOL_CALL_LIMIT_REACHED");
      return { structuredResponse: finalAction, toolExecutions: runContext.collector.executions, modelCalls: 1 };
    } };
    const input = agentCoreInputFixture(); input.availableTools = [...registry.definitions()]; input.limits = { ...input.limits, maxToolCalls: 1 };
    const result = await new DeepAgentHarness({ invoker, registeredToolNames: new Set(registry.definitions().map(({ name }) => name)), toolRegistry: registry, maxRepairs: 0 }).run(input, new AbortController().signal);
    expect(result.output.action).toEqual(finalAction.action);
    expect(result.toolExecutions).toEqual(expect.arrayContaining([expect.objectContaining({ name: "feed_read", ok: true }), expect.objectContaining({ name: mcpToolAlias("stub", "search"), ok: false, error: "Tool call limit reached. No more Tools can be used for this task." })]));
    expect(result.toolExecutions.map(({ name }) => name)).toEqual(["feed_read", mcpToolAlias("stub", "search")]);
    expect(registry.isExperienceEvidence("feed_read")).toBe(true);
  });
});
