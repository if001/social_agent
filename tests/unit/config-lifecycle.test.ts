import { mkdir, readdir, writeFile } from "node:fs/promises";
import { Pool } from "pg";

import { ProcessLifecycle } from "../../src/bootstrap/lifecycle.js";
import { assertDistinctBotConfigs, loadConfig, parseSchedulerTimings } from "../../src/config/config.js";
import { loadBotStartConfig, parseBotStartArguments } from "../../src/bootstrap/bot-start.js";
import { loadPageIngestStartConfig, parsePageIngestStartArguments } from "../../src/bootstrap/page-ingest-start.js";
import { loadInitialSelfFile } from "../../src/config/initial-self.js";
import { loadExplorationDomainCatalog } from "../../src/config/exploration-domains.js";
import { FixedClock, SequenceIdGenerator } from "../../src/infrastructure/system.js";
import { redactSecrets } from "../../src/observability/redaction.js";
import { ResourceScope, temporaryDirectory } from "../../src/testing/resource-scope.js";
import { createBotComposition } from "../../src/bootstrap/bot-composition.js";

const required = `BOT_ID=sample\nPOSTGRES_URL=postgres://sample\nADMIN_POSTGRES_URL=postgres://admin\nSIMPLE_CLIENT_BASE_URL=http://web\nOLLAMA_BASE_URL=https://chat\nOLLAMA_API_KEY=sample-key\nOLLAMA_CHAT_MODEL=chat\nOLLAMA_EMBEDDING_BASE_URL=http://embedding\nOLLAMA_EMBEDDING_MODEL=embed\nOLLAMA_EMBEDDING_DIMENSION=768\n`;

describe("configuration and lifecycle", () => {
  it("FR-6: validates versioned Initial Self YAML separately from Persona", async () => {
    const scope = new ResourceScope(); const cwd = await temporaryDirectory(scope);
    const valid = `${cwd}/initial-self.yaml`;
    await writeFile(valid, `version: 1\nfamily:\n  id: family\n  name: Family\nagent:\n  id: ao\npersonModels:\n  - subjectId: ao\n    aspects:\n      character:\n        summary: |\n          共通の傾向\n          技術を試すことが好きで、根拠のない断定は嫌い\n      values:\n        summary: |\n          経験を始めた\n          経験をつなぐ\n`);
    const loaded = await loadInitialSelfFile(valid);
    expect(loaded).toMatchObject({ family: { id: "family" }, agent: { id: "ao" }, initialState: { concerns: [],  } });
    expect(loaded.personModels[0]?.aspects.character?.summary).toContain("技術を試す");
    for (const legacyField of ["values", "interests", "preferences", "roles"]) {
      const path = `${cwd}/legacy-${legacyField}.yaml`;
      await writeFile(path, `version: 1\nfamily: { id: family, name: Family }\nagent: { id: ao, ${legacyField}: 古い値 }\npersonModels:\n  - subjectId: ao\n    aspects:\n      character: { summary: 傾向 }\n`);
      await expect(loadInitialSelfFile(path)).rejects.toThrow();
    }
    await writeFile(`${cwd}/invalid-self.yaml`, `version: 1\nfamily: { id: family, name: Family }\nagent: { id: ao }\n`);
    await expect(loadInitialSelfFile(`${cwd}/invalid-self.yaml`)).rejects.toThrow();
    await scope.close();
  });

  it("FR-6, FR-7: loads Initial Self values from a test-only config", async () => {
    const scope = new ResourceScope(); const cwd = await temporaryDirectory(scope);
    const fixture = `${cwd}/initial-self-fixture.yaml`;
    await writeFile(fixture, `version: 1\nfamily:\n  id: fixture-family\n  name: Fixture Family\nagent:\n  id: fixture-agent\npersonModels:\n  - subjectId: fixture-agent\n    aspects:\n      character:\n        summary: テスト用の自己像\n      values:\n        summary: テスト用の価値\n  - subjectId: fixture-peer\n    aspects:\n      character:\n        summary: まだよく知らない相手\nattention:\n  name: 0.11\n  basic: 0.22\n  person: 0.33\n  concern: 0.44\n  breadth: 0.55\n  depth: 0.66\n  model: 0.77\n  basicRamp: 0.88\nsubstrate:\n  embodiment: software-agent\n  body:\n    form: software-process\n  continuity:\n    body: テスト用の身体の連続\n    model: テスト用の思考の連続\n    memory: テスト用の記憶の連続\n    tools: テスト用の道具の連続\n    knowledge: テスト用の知識の連続\ninitialState:\n  concerns: []\n`);
    const loaded = await loadInitialSelfFile(fixture);
    expect(loaded.family).toEqual({ id: "fixture-family", name: "Fixture Family" });
    expect(loaded.agent).toEqual({ id: "fixture-agent" });
    expect(loaded.personModels.find(({ subjectId }) => subjectId === "fixture-agent")?.aspects).toEqual({ character: { summary: "テスト用の自己像" }, values: { summary: "テスト用の価値" } });
    expect(loaded.attention).toEqual({ name: 0.11, basic: 0.22, person: 0.33, concern: 0.44, breadth: 0.55, depth: 0.66, model: 0.77, basicRamp: 0.88 });
    expect(loaded.substrate).toEqual({ embodiment: "software-agent", body: { form: "software-process" }, continuity: { body: "テスト用の身体の連続", model: "テスト用の思考の連続", memory: "テスト用の記憶の連続", tools: "テスト用の道具の連続", knowledge: "テスト用の知識の連続" } });
    await scope.close();
  });

  it("FR-6, FR-7: loads every committed Initial Self file without asserting mutable values", async () => {
    const directory = "config/initial-self";
    const files = (await readdir(directory)).filter((name) => name.endsWith(".yaml")).sort();
    expect(files.length).toBeGreaterThan(0);
    const loaded = await Promise.all(files.map((name) => loadInitialSelfFile(`${directory}/${name}`)));
    expect(loaded.every(({ version }) => version === 1)).toBe(true);
    expect(loaded.every(({ agent, personModels }) => personModels.some(({ subjectId }) => subjectId === agent.id))).toBe(true);
  });

  it("FR-28: loads a broad and duplicate-free exploration domain catalog", async () => {
    const catalog = await loadExplorationDomainCatalog("config/exploration-domains.yaml");
    expect(catalog.topics.length).toBeGreaterThanOrEqual(100);
    expect(catalog.topics.length).toBeLessThanOrEqual(200);
    expect(new Set(catalog.topics).size).toBe(catalog.topics.length);
    expect(catalog.topics).toEqual(expect.arrayContaining(["古代メソポタミアの都市と粘土板記録", "人工知能の評価と限界", "発酵食品と微生物文化", "詩の韻律と声"]));
  });

  it("NFR-13: loads sample, then .env, then process overrides", async () => {
    const scope = new ResourceScope(); const cwd = await temporaryDirectory(scope);
    await writeFile(`${cwd}/.env.sample`, required); await writeFile(`${cwd}/.env`, "BOT_ID=local\nOLLAMA_CHAT_MODEL=local-model\n");
    const config = await loadConfig({ cwd, environment: { BOT_ID: "process" } });
    expect(config.botId).toBe("process"); expect(config.agentChat.model).toBe("local-model"); expect(config.auxChat.model).toBe("local-model"); expect(config.embedding.dimension).toBe(768);
    expect(config).toMatchObject({ runtimeCorrelationTtlMs: 604_800_000, runtimeRateWindowRetentionMs: 3_600_000, agentGraphRecursionLimit: 256 });
    expect(config.schedulerTimings).toEqual({ scanIntervalMs: 30_000, autonomyReviewIntervalMs: 86_400_000, concernFormationIntervalMs: 86_400_000, stateReviewIntervalMs: 86_400_000, personReviewQuietMs: 600_000, personReviewMinPending: 3, concernStaleAfterMs: 2_592_000_000, concernStaleMinReflectionSessions: 2, concernReevaluationAggregationMs: 300_000, retryDelayMs: 300_000, leaseMs: 60_000 });
    await scope.close();
  });

  it("FR-88: loads only the peer configuration owned by the active bot", async () => {
    const scope = new ResourceScope(); const cwd = await temporaryDirectory(scope);
    await writeFile(`${cwd}/.env.sample`, required); await mkdir(`${cwd}/config/agent-peers`, { recursive: true });
    await writeFile(`${cwd}/config/agent-peers/sample.yaml`, "version: 1\nagentId: sample\npeers:\n  - agentId: aka\n    displayName: アカ\n    discordUserId: discord-aka\n    channelId: channel\n");
    await expect(loadConfig({ cwd, environment: {} })).resolves.toMatchObject({ peers: { agentId: "sample", peers: [{ agentId: "aka", discordUserId: "discord-aka" }] } });
    await writeFile(`${cwd}/config/agent-peers/sample.yaml`, "version: 1\nagentId: sample\npeers:\n  - agentId: aka\n    displayName: channel\n    discordUserId: discord-aka\n    channelId: channel\n");
    await expect(loadConfig({ cwd, environment: {} })).rejects.toThrow("reserved response recipient name");
    await writeFile(`${cwd}/config/agent-peers/sample.yaml`, "version: 1\nagentId: another\npeers: []\n");
    await expect(loadConfig({ cwd, environment: {} })).rejects.toThrow("BOT_ID");
    await scope.close();
  });

  it("FR-88: does not expose arbitrary internal agent delivery to Agent Core", async () => {
    const scope = new ResourceScope(); const cwd = await temporaryDirectory(scope); await writeFile(`${cwd}/.env.sample`, required);
    const config = await loadConfig({ cwd, environment: {} }); const pool = new Pool({ connectionString: config.database.url });
    const composition = await createBotComposition({ pool, config, queue: { publish: () => Promise.resolve(), subscribe: () => Promise.resolve() } });
    expect(composition.toolRegistry.definitions().map(({ name }) => name)).not.toContain("agent_send");
    expect(composition.limits).toMatchObject({ maxSteps: 22, maxToolCalls: 20 });
    await pool.end(); await scope.close();
  });

  it("NFR-10: loads runtime-state retention from environment", async () => {
    const scope = new ResourceScope(); const cwd = await temporaryDirectory(scope); await writeFile(`${cwd}/.env.sample`, required);
    const config = await loadConfig({ cwd, environment: { RUNTIME_CORRELATION_TTL_MS: "2000", RUNTIME_RATE_WINDOW_RETENTION_MS: "3000" } });
    expect(config).toMatchObject({ runtimeCorrelationTtlMs: 2000, runtimeRateWindowRetentionMs: 3000 });
    await scope.close();
  });

  it("FR-39, NFR-6: loads every autonomous schedule timing from environment", async () => {
    const scope = new ResourceScope(); const cwd = await temporaryDirectory(scope); await writeFile(`${cwd}/.env.sample`, required);
    const config = await loadConfig({ cwd, environment: { SCHEDULER_INTERVAL_MS: "1000", AUTONOMY_REVIEW_INTERVAL_MS: "2000", CONCERN_FORMATION_INTERVAL_MS: "2500", STATE_REVIEW_INTERVAL_MS: "3000", PERSON_REVIEW_QUIET_MS: "600000", PERSON_REVIEW_MIN_PENDING: "4", CONCERN_REEVALUATION_AGGREGATION_MS: "4000", SCHEDULER_RETRY_DELAY_MS: "7000", SCHEDULER_LEASE_MS: "8000", FILE_READ_ROOTS: "./read-a,./read-b", FILE_WRITE_ROOTS: "./write" } });
    expect(config.schedulerTimings).toEqual({ scanIntervalMs: 1000, autonomyReviewIntervalMs: 2000, concernFormationIntervalMs: 2500, stateReviewIntervalMs: 3000, personReviewQuietMs: 600_000, personReviewMinPending: 4, concernStaleAfterMs: 2_592_000_000, concernStaleMinReflectionSessions: 2, concernReevaluationAggregationMs: 4000, retryDelayMs: 7000, leaseMs: 8000 });
    expect(config.fileReadRoots).toEqual([`${cwd}/read-a`, `${cwd}/read-b`]); expect(config.fileWriteRoots).toEqual([`${cwd}/write`]);
    await scope.close();
  });

  it("FR-45: parses configurable idle quiet hours", () => {
    const timings = parseSchedulerTimings({ AUTONOMY_IDLE_QUIET_HOURS: "23:00-07:00", AUTONOMY_IDLE_QUIET_TIME_ZONE: "Asia/Tokyo" });
    expect(timings.idleQuietHours).toEqual({ startMinutes: 1380, endMinutes: 420, timeZone: "Asia/Tokyo" });
  });

  it("NFR-1, NFR-10: loads process-specific bot files after .env and keeps bot destinations distinct", async () => {
    const scope = new ResourceScope(); const cwd = await temporaryDirectory(scope);
    await writeFile(`${cwd}/.env.sample`, required);
    await mkdir(`${cwd}/config`, { recursive: true });
    await writeFile(`${cwd}/config/exploration-domains.yaml`, `version: 1\ntopics:\n${Array.from({ length: 100 }, (_, index) => `  - exploration-topic-${String(index + 1)}`).join("\n")}\n`);
    await writeFile(`${cwd}/.env`, "BOT_ID=local\n");
    const discord = "DISCORD_BOT_TOKEN=secret\nDISCORD_BOT_USER_ID=user\nDISCORD_OWNER_IDS=owner,owner\nDISCORD_CHANNEL_IDS=channel\n";
    await writeFile(`${cwd}/.env.bot-a`, `BOT_ID=bot-a\n${discord}`);
    await writeFile(`${cwd}/.env.bot-b`, `BOT_ID=bot-b\n${discord}`);
    const first = await loadBotStartConfig(["--env-file", ".env.bot-a"], { cwd, environment: {} });
    const second = await loadBotStartConfig(["--env-file", ".env.bot-b"], { cwd, environment: {} });
    if (first.discord === undefined) throw new Error("missing first Discord config");
    const firstDiscord = first.discord;
    expect(first).toMatchObject({ botId: "bot-a", defaultOutputDestination: "discord:bot-a", discord: { ownerIds: ["owner"], channelIds: ["channel"], queueDestination: "discord:bot-a" } });
    expect(second.discord?.queueDestination).toBe("discord:bot-b");
    expect(() => { assertDistinctBotConfigs([first, second]); }).not.toThrow();
    expect(() => { assertDistinctBotConfigs([first, { ...second, botId: "bot-a" }]); }).toThrow("BOT_ID");
    expect(() => { assertDistinctBotConfigs([first, { ...second, discord: firstDiscord }]); }).toThrow("DISCORD_QUEUE_DESTINATION");
    await scope.close();
  });

  it("FR-6: loads a bot persona without adding experiential state or a user address", async () => {
    const scope = new ResourceScope(); const cwd = await temporaryDirectory(scope); await writeFile(`${cwd}/.env.sample`, `${required}BOT_PERSONA_FILE=persona.yaml\n`);
    await writeFile(`${cwd}/persona.yaml`, `version: 1\nidentity:\n  displayName: アオ\ncommunication:\n  language: ja\n  firstPerson: 僕\n  tone: [明るい]\n  responseStyle: [簡潔に話す]\n  avoid: []\n`);
    const config = await loadConfig({ cwd, environment: {} });
    expect(config.persona).toEqual({ version: 1, identity: { displayName: "アオ" }, communication: { language: "ja", firstPerson: "僕", tone: ["明るい"], responseStyle: ["簡潔に話す"], avoid: [] } });
    expect(config.persona).not.toHaveProperty("userAddress"); expect(config.persona).not.toHaveProperty("roles");
    await scope.close();
  });

  it("FR-6: uses the conventional persona path and rejects an invalid configured persona", async () => {
    const scope = new ResourceScope(); const cwd = await temporaryDirectory(scope); await writeFile(`${cwd}/.env.sample`, required); await mkdir(`${cwd}/config/personas`, { recursive: true });
    await writeFile(`${cwd}/config/personas/sample.yaml`, `version: 1\nidentity: { displayName: Sample }\ncommunication: { firstPerson: I, tone: [calm] }\n`);
    await expect(loadConfig({ cwd, environment: {} })).resolves.toMatchObject({ persona: { identity: { displayName: "Sample" } } });
    await writeFile(`${cwd}/invalid.yaml`, `version: 1\nidentity: {}\ncommunication: {}\n`);
    await expect(loadConfig({ cwd, environment: { BOT_PERSONA_FILE: "invalid.yaml" } })).rejects.toThrow();
    await scope.close();
  });

  it("NFR-10: validates the bot:start argument and required Discord allowlist contract", async () => {
    expect(parseBotStartArguments([])).toEqual({});
    expect(() => parseBotStartArguments(["--unknown"])).toThrow("Usage");
    const scope = new ResourceScope(); const cwd = await temporaryDirectory(scope); await writeFile(`${cwd}/.env.sample`, required);
    await expect(loadBotStartConfig([], { cwd, environment: {} })).rejects.toThrow("Discord configuration");
    await expect(loadBotStartConfig([], { cwd, environment: { DISCORD_BOT_TOKEN: "do-not-print", DISCORD_BOT_USER_ID: "user", DISCORD_CHANNEL_IDS: "channel" } })).rejects.toThrow("DISCORD_OWNER_IDS");
    await scope.close();
  });

  it("NFR-10: loads page-ingest:start configuration from a process-specific file", async () => {
    expect(parsePageIngestStartArguments([])).toEqual({});
    expect(() => parsePageIngestStartArguments(["--unknown"])).toThrow("Usage");
    const scope = new ResourceScope(); const cwd = await temporaryDirectory(scope); await writeFile(`${cwd}/.env.sample`, required);
    await writeFile(`${cwd}/.env.page-ingest`, "BOT_ID=ao\nDISCORD_BOT_TOKEN=secret\nDISCORD_BOT_USER_ID=bot\nDISCORD_OWNER_IDS=owner\nDISCORD_CHANNEL_IDS=pages\n");
    await expect(loadPageIngestStartConfig(["--env-file", ".env.page-ingest"], { cwd, environment: {} })).resolves.toMatchObject({ botId: "ao", discord: { botUserId: "bot", ownerIds: ["owner"], channelIds: ["pages"] } });
    await scope.close();
  });

  it("NFR-10: rejects invalid URLs, dimensions, mixed endpoints and partial Discord settings", async () => {
    const scope = new ResourceScope(); const cwd = await temporaryDirectory(scope); await writeFile(`${cwd}/.env.sample`, required);
    await expect(loadConfig({ cwd, environment: { SIMPLE_CLIENT_BASE_URL: "file:///tmp", OLLAMA_EMBEDDING_DIMENSION: "0" } })).rejects.toThrow();
    await expect(loadConfig({ cwd, environment: { OLLAMA_EMBEDDING_BASE_URL: "https://chat" } })).rejects.toThrow();
    await expect(loadConfig({ cwd, environment: { DISCORD_BOT_TOKEN: "token" } })).rejects.toThrow();
    await scope.close();
  });

  it("NFR-13: redacts secrets recursively", () => {
    expect(redactSecrets({ OLLAMA_API_KEY: "key", nested: { discordToken: "token", safe: "yes" } })).toEqual({ OLLAMA_API_KEY: "[REDACTED]", nested: { discordToken: "[REDACTED]", safe: "yes" } });
  });

  it("NFR-9: provides deterministic clock and IDs", () => {
    const clock = new FixedClock(new Date("2026-01-01T00:00:00Z")); clock.advance(1_000);
    expect(clock.now().toISOString()).toBe("2026-01-01T00:00:01.000Z");
    const ids = new SequenceIdGenerator(["one"]); expect(ids.next()).toBe("one"); expect(() => { ids.next(); }).toThrow("exhausted");
  });

  it("NFR-6: enforces lifecycle transitions and refuses new work while stopping", () => {
    const lifecycle = new ProcessLifecycle(); expect(() => { lifecycle.assertAccepting(); }).toThrow();
    lifecycle.transition("ready"); lifecycle.assertAccepting(); lifecycle.transition("degraded"); lifecycle.transition("stopping");
    expect(lifecycle.signal.aborted).toBe(true); expect(() => { lifecycle.assertAccepting(); }).toThrow(); lifecycle.transition("stopped");
  });

  it("NFR-13: separates agent and auxiliary model settings and thinking defaults", async () => {
    const scope = new ResourceScope(); const cwd = await temporaryDirectory(scope);
    await writeFile(`${cwd}/.env.sample`, `${required}OLLAMA_AGENT_MODEL=agent-model\nOLLAMA_AGENT_THINK=true\nOLLAMA_AUX_MODEL=aux-model\n`);
    const config = await loadConfig({ cwd, environment: {} });
    expect(config.agentChat).toMatchObject({ model: "agent-model", think: true });
    expect(config.auxChat).toMatchObject({ model: "aux-model", think: false });
  });

  it("FR-133: loads RSS_FEED_URLS as a lossless JSON array and defaults MCP settings without a config file", async () => {
    const scope = new ResourceScope(); const cwd = await temporaryDirectory(scope);
    await writeFile(`${cwd}/.env.sample`, required);
    const config = await loadConfig({ cwd, environment: { RSS_FEED_URLS: JSON.stringify(["https://example.test/feed?topic=a,b", "https://example.test/other"]), RSS_FEED_MAX_RESPONSE_BYTES: "1234" } });
    expect(config.rss).toEqual({ feedUrls: ["https://example.test/feed?topic=a,b", "https://example.test/other"], maxResponseBytes: 1234 });
    expect(config.mcp).toMatchObject({ servers: [], maxRunModelResultCharacters: 6000, maxTotalTools: 16 });
    const mixed = await loadConfig({ cwd, environment: { RSS_FEED_URLS: JSON.stringify(["http://unsafe.test/rss", "https://news.ycombinator.com/rss", "https://example.test/rss?token=secret", "https://b.hatena.ne.jp/hotentry.rss"]) } });
    expect(mixed.rss.feedUrls).toEqual(["https://news.ycombinator.com/rss", "https://b.hatena.ne.jp/hotentry.rss"]);
    await expect(loadConfig({ cwd, environment: { RSS_FEED_URLS: "not-json" } })).rejects.toThrow("JSON string array");
    await scope.close();
  });


  it("FR-133, AC-42: registers the configured RSS tools in the bot composition", async () => {
    const scope = new ResourceScope(); const cwd = await temporaryDirectory(scope);
    await writeFile(`${cwd}/.env.sample`, required);
    const config = await loadConfig({ cwd, environment: { RSS_FEED_URLS: JSON.stringify(["https://news.ycombinator.com/rss"]) } });
    const pool = new Pool({ connectionString: config.database.url });
    const composition = await createBotComposition({ pool, config, queue: { publish: () => Promise.resolve(), subscribe: () => Promise.resolve() } });
    expect(composition.toolRegistry.definitions().map(({ name }) => name)).toEqual(expect.arrayContaining(["feed_list", "feed_read"]));
    expect(composition.toolRegistry.isExperienceEvidence("feed_read")).toBe(true);
    expect(composition.toolRegistry.isExperienceEvidence("feed_list")).toBe(false);
    await pool.end(); await scope.close();
  });


  it("FR-132, NFR-13: resolves MCP credentials from merged .env input and isolates malformed MCP config", async () => {
    const scope = new ResourceScope(); const cwd = await temporaryDirectory(scope);
    await mkdir(`${cwd}/config`, { recursive: true });
    await writeFile(`${cwd}/.env.sample`, required);
    const yaml = `version: 1
servers:
  - id: stub
    enabled: true
    transport: streamable-http
    url: https://mcp.test/rpc
    auth: { type: bearer, tokenEnvironmentVariable: STUB_MCP_TOKEN }
    allowedTools:
      - name: search
        approvedDescriptorSha256: "0000000000000000000000000000000000000000000000000000000000000000"
        resultPolicy: standard
        experienceEvidence: true
    allowedContexts: [agent-core]
`;
    await writeFile(`${cwd}/config/mcp-servers.yaml`, yaml);
    await writeFile(`${cwd}/.env`, "STUB_MCP_TOKEN=from-dotenv\n");
    const valid = await loadConfig({ cwd, environment: {} });
    expect(valid.mcp.servers[0]?.authorizationToken).toBe("from-dotenv");
    await writeFile(`${cwd}/config/mcp-servers.yaml`, "version: [unterminated\n");
    const malformed = await loadConfig({ cwd, environment: {} });
    expect(malformed.mcp.servers).toEqual([]);
    expect(malformed.mcp.problems?.length).toBeGreaterThan(0);
    await scope.close();
  });

});
