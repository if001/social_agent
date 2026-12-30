import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { mkdir, writeFile } from "node:fs/promises";

import { createBotComposition } from "../../src/bootstrap/bot-composition.js";
import { loadConfig } from "../../src/config/config.js";
import type { McpFetch } from "../../src/infrastructure/tools/mcp-client.js";
import { mcpDescriptorSha256, mcpToolAlias } from "../../src/infrastructure/tools/mcp-tools.js";
import { ResourceScope, temporaryDirectory } from "../../src/testing/resource-scope.js";
import { createIntegrationDatabase, integrationDatabaseConfigured } from "../support/integration-database.js";

const required = "BOT_ID=sample\nPOSTGRES_URL=postgres://sample\nADMIN_POSTGRES_URL=postgres://admin\nSIMPLE_CLIENT_BASE_URL=https://web.test\nOLLAMA_BASE_URL=https://chat.test\nOLLAMA_API_KEY=sample-key\nOLLAMA_CHAT_MODEL=chat\nOLLAMA_EMBEDDING_BASE_URL=https://embedding.test\nOLLAMA_EMBEDDING_MODEL=embed\nOLLAMA_EMBEDDING_DIMENSION=768\n";
const search = { name: "search", description: "Search the test collection", inputSchema: { type: "object", properties: { q: { type: "string" } }, required: ["q"], additionalProperties: false } };
const describeDatabase = integrationDatabaseConfigured() ? describe : describe.skip;

describeDatabase("MCP/RSS composition", () => {
  let database: ReturnType<typeof createIntegrationDatabase>;
  beforeAll(async () => { database = createIntegrationDatabase(); await database.prepare(); });
  afterAll(async () => { await database.close(); });

  it("FR-132, FR-133, AC-41, AC-42: registers approved MCP and configured feed tools through the composed runtime", async () => {
    const scope = new ResourceScope(); const cwd = await temporaryDirectory(scope);
    await writeFile(`${cwd}/.env.sample`, required);
    await mkdir(`${cwd}/config`, { recursive: true });
    await writeFile(`${cwd}/config/mcp-servers.yaml`, `version: 1\nservers:\n  - id: stub\n    enabled: true\n    transport: streamable-http\n    url: https://mcp.test/rpc\n    auth: { type: bearer, tokenEnvironmentVariable: MCP_TEST_TOKEN }\n    allowedTools:\n      - name: search\n        approvedDescriptorSha256: ${mcpDescriptorSha256(search)}\n        resultPolicy: standard\n        experienceEvidence: true\n    allowedContexts: [agent-core]\n`);
    const config = await loadConfig({
      cwd,
      environment: {
        POSTGRES_URL: process.env.TEST_POSTGRES_URL ?? "postgres://missing",
        ADMIN_POSTGRES_URL: process.env.TEST_ADMIN_POSTGRES_URL ?? "postgres://missing-admin",
        MCP_TEST_TOKEN: "integration-token",
        RSS_FEED_URLS: JSON.stringify(["https://news.ycombinator.com/rss"])
      }
    });
    const fetcher: McpFetch = (_input, init) => {
      if (typeof init?.body !== "string") throw new Error("expected a string request body");
      const request = JSON.parse(init.body) as { id?: number; method: string };
      if (request.method === "initialize") return Promise.resolve(new Response(JSON.stringify({ jsonrpc: "2.0", id: request.id, result: { protocolVersion: "2025-11-25", capabilities: { tools: {} }, serverInfo: {} } }), { status: 200, headers: { "content-type": "application/json" } }));
      if (request.method === "notifications/initialized") return Promise.resolve(new Response(null, { status: 202 }));
      if (request.method === "tools/list") return Promise.resolve(new Response(JSON.stringify({ jsonrpc: "2.0", id: request.id, result: { tools: [search] } }), { status: 200, headers: { "content-type": "application/json" } }));
      if (request.method === "tools/call") return Promise.resolve(new Response(JSON.stringify({ jsonrpc: "2.0", id: request.id, result: { content: [{ type: "text", text: "composition MCP finding" }] } }), { status: 200, headers: { "content-type": "application/json" } }));
      throw new Error("unexpected MCP method");
    };
    const composition = await createBotComposition({ pool: database.pool, config, mcpFetcher: fetcher, queue: { publish: () => Promise.resolve(), subscribe: () => Promise.resolve() } });
    const names = composition.toolRegistry.definitions().map(({ name }) => name);
    expect(names).toEqual(expect.arrayContaining(["feed_list", "feed_read", mcpToolAlias("stub", "search")]));
    const result = await composition.toolRegistry.execute("feed_list", {}, { agentId: "sample", runId: "run-feed", idempotencyKey: "feed-list" }, new AbortController().signal);
    expect(JSON.stringify(result)).toContain("https://news.ycombinator.com/rss");
    const mcpResult = await composition.toolRegistry.execute(mcpToolAlias("stub", "search"), { q: "topic" }, { agentId: "sample", runId: "run-mcp", idempotencyKey: "mcp-call" }, new AbortController().signal);
    expect(JSON.stringify(mcpResult)).toContain("composition MCP finding");
    await scope.close();
  });
});
