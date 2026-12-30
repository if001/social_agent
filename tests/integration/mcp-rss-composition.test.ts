import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { createBotComposition } from "../../src/bootstrap/bot-composition.js";
import { loadConfig } from "../../src/config/config.js";
import { ResourceScope, temporaryDirectory } from "../../src/testing/resource-scope.js";
import { createIntegrationDatabase, integrationDatabaseConfigured } from "../support/integration-database.js";

const required = "BOT_ID=sample\nPOSTGRES_URL=postgres://sample\nADMIN_POSTGRES_URL=postgres://admin\nSIMPLE_CLIENT_BASE_URL=https://web.test\nOLLAMA_BASE_URL=https://chat.test\nOLLAMA_API_KEY=sample-key\nOLLAMA_CHAT_MODEL=chat\nOLLAMA_EMBEDDING_BASE_URL=https://embedding.test\nOLLAMA_EMBEDDING_MODEL=embed\nOLLAMA_EMBEDDING_DIMENSION=768\n";
const describeDatabase = integrationDatabaseConfigured() ? describe : describe.skip;

describeDatabase("MCP/RSS composition", () => {
  let database: ReturnType<typeof createIntegrationDatabase>;
  beforeAll(async () => { database = createIntegrationDatabase(); await database.prepare(); });
  afterAll(async () => { await database.close(); });

  it("FR-133, AC-42: registers configured feed tools and feeds' initial source list through the composed runtime", async () => {
    const scope = new ResourceScope(); const cwd = await temporaryDirectory(scope);
    const { writeFile } = await import("node:fs/promises");
    await writeFile(`${cwd}/.env.sample`, required);
    const config = await loadConfig({
      cwd,
      environment: {
        POSTGRES_URL: process.env.TEST_POSTGRES_URL ?? "postgres://missing",
        ADMIN_POSTGRES_URL: process.env.TEST_ADMIN_POSTGRES_URL ?? "postgres://missing-admin",
        RSS_FEED_URLS: JSON.stringify(["https://news.ycombinator.com/rss"])
      }
    });
    const composition = await createBotComposition({ pool: database.pool, config, queue: { publish: () => Promise.resolve(), subscribe: () => Promise.resolve() } });
    const names = composition.toolRegistry.definitions().map(({ name }) => name);
    expect(names).toEqual(expect.arrayContaining(["feed_list", "feed_read"]));
    const result = await composition.toolRegistry.execute("feed_list", {}, { agentId: "sample", runId: "run-feed", idempotencyKey: "feed-list" }, new AbortController().signal);
    expect(JSON.stringify(result)).toContain("https://news.ycombinator.com/rss");
    await scope.close();
  });
});
