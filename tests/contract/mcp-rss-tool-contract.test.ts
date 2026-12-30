import { describe, expect, it } from "vitest";

import { ToolRegistry } from "../../src/application/tool-registry.js";
import type { McpServerConfig, McpSettings } from "../../src/config/mcp-servers.js";
import { projectToolResultForModel } from "../../src/infrastructure/agent/tool-result-model-view.js";
import type { FeedTransport } from "../../src/infrastructure/tools/feed-tools.js";
import { createFeedTools } from "../../src/infrastructure/tools/feed-tools.js";
import type { McpFetch } from "../../src/infrastructure/tools/mcp-client.js";
import { createMcpTools, mcpDescriptorSha256, mcpToolAlias } from "../../src/infrastructure/tools/mcp-tools.js";
import { ModelResultBudget } from "../../src/infrastructure/tools/model-result-budget.js";

const search = { name: "search", description: "Search one Collection", inputSchema: { type: "object", properties: { q: { type: "string" } }, required: ["q"], additionalProperties: false } };
const feedUrl = "https://feeds.example.test/rss";
const rss = `<rss version="2.0"><channel><title>Contract Feed</title><link>https://feeds.example.test</link><description>d</description><item><title>Article</title><link>https://example.test/a</link><description>Summary</description></item></channel></rss>`;

function server(): McpServerConfig {
  return { id: "stub", enabled: true, transport: "streamable-http", url: "https://mcp.test/rpc", authorizationToken: "contract-token", allowedTools: [{ name: "search", approvedDescriptorSha256: mcpDescriptorSha256(search), resultPolicy: "standard", experienceEvidence: true }], allowedContexts: ["agent-core"], connectTimeoutMs: 1_000, discoveryTimeoutMs: 1_000, maxDiscoveryPages: 5, maxDiscoveryResponseBytes: 100_000, maxDiscoveryTotalBytes: 200_000, maxDiscoveredTools: 20, maxTools: 8, maxDescriptorCharacters: 8_000, maxModelResultCharacters: 2_000, maxCallsPerRun: 5, timeoutMs: 1_000, maxResponseBytes: 100_000 };
}

const settings: McpSettings = { startupBudgetMs: 1_000, maxRunModelResultCharacters: 6_000, maxTotalTools: 16, maxTotalDescriptorCharacters: 16_000, servers: [server()] };

describe("MCP/RSS external Tool contract", () => {
  it("FR-132, FR-133, AC-41, AC-42: exposes adapter tools through the existing ToolRegistry and natural-language result projection", async () => {
    const fetcher: McpFetch = (_input, init) => {
      if (typeof init?.body !== "string") throw new Error("expected a string request body");
      const request = JSON.parse(init.body) as { id?: number; method: string };
      if (request.method === "initialize") return Promise.resolve(new Response(JSON.stringify({ jsonrpc: "2.0", id: request.id, result: { protocolVersion: "2025-11-25", capabilities: { tools: {} }, serverInfo: {} } }), { status: 200, headers: { "content-type": "application/json" } }));
      if (request.method === "notifications/initialized") return Promise.resolve(new Response(null, { status: 202 }));
      if (request.method === "tools/list") return Promise.resolve(new Response(JSON.stringify({ jsonrpc: "2.0", id: request.id, result: { tools: [search] } }), { status: 200, headers: { "content-type": "application/json" } }));
      if (request.method === "tools/call") return Promise.resolve(new Response(JSON.stringify({ jsonrpc: "2.0", id: request.id, result: { content: [{ type: "text", text: "MCP finding" }] } }), { status: 200, headers: { "content-type": "application/json" } }));
      throw new Error("unexpected MCP method");
    };
    const transport: FeedTransport = () => Promise.resolve({ status: 200, body: rss });
    const budget = new ModelResultBudget(6_000);
    const tools = [...await createMcpTools(settings, { fetcher, resultBudget: budget }), ...createFeedTools({ feedUrls: [feedUrl], maxResponseBytes: 10_000, transport, resultBudget: budget })];
    const registry = new ToolRegistry(tools);
    const alias = mcpToolAlias("stub", "search");
    expect(registry.definitions().map(({ name }) => name)).toEqual(expect.arrayContaining([alias, "feed_list", "feed_read"]));
    expect(registry.definitions().find(({ name }) => name === alias)?.inputSchema).toMatchObject({ type: "object", properties: { q: { type: "string" } }, required: ["q"] });
    expect(registry.definitions().find(({ name }) => name === "feed_read")?.description).toContain("web_list");
    expect(registry.isExperienceEvidence(alias)).toBe(true);
    expect(registry.isExperienceEvidence("feed_read")).toBe(true);
    expect(registry.isExperienceEvidence("feed_list")).toBe(false);
    const context = { agentId: "a", runId: "contract-run", idempotencyKey: "one" }; const signal = new AbortController().signal;
    const mcpResult = await registry.execute(alias, { q: "topic" }, context, signal);
    const feedResult = await registry.execute("feed_read", { url: feedUrl, limit: 1 }, { ...context, idempotencyKey: "two" }, signal);
    expect(mcpResult.ok).toBe(true);
    expect(feedResult.ok).toBe(true);
    expect(projectToolResultForModel(alias, mcpResult.ok ? mcpResult.value : null, registry)).toContain("MCP finding");
    expect(projectToolResultForModel("feed_read", feedResult.ok ? feedResult.value : null, registry)).toContain("Contract Feed");
    expect(typeof registry.projectResult("feed_read", feedResult.ok ? feedResult.value : undefined, "immediate")).toBe("string");
  });
});
