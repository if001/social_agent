import { mkdir, readFile, symlink, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { z } from "zod";

import { ToolRegistry } from "../../src/application/tool-registry.js";
import { describeConcern, describeFeeling, describeMood } from "../../src/domain/agent-state-view.js";
import { createAgentContextTools, type AgentContextToolRepository } from "../../src/infrastructure/tools/agent-context-tools.js";
import { createFileTools } from "../../src/infrastructure/tools/file-tools.js";
import { createWebTools, WEB_ARCHIVE_RESULT_MAX_CHARACTERS } from "../../src/infrastructure/tools/web-tools.js";
import { webSummarySystemPrompt } from "../../src/infrastructure/agent/web-summary-harness.js";
import { canonicalizeWebUrl } from "../../src/infrastructure/persistence/postgres-web-archive.js";
import { ResourceScope, temporaryDirectory } from "../../src/testing/resource-scope.js";

describe("tools", () => {
  it("FR-114: renders canonical Concern and affect values as an Agent-readable view", () => {
    expect(describeConcern("記憶が連鎖伝達で変質する条件", ["curiosity", "verification"])).toBe("関心: 記憶が連鎖伝達で変質する条件\n動機: 知りたい、確かめたい");
    expect(describeFeeling([{ emotion: "anger", intensity: 3 }])).toBe("怒り（強さ 3）");
    expect(describeMood({ levels: { anger: 8, curiosity: 4 } })).toBe("怒り（強さ 2）、好奇心（強さ 1）");
  });

  it("FR-114, AC-25: preserves an unknown enum code in the readable view instead of failing the Tool", () => {
    expect(describeFeeling([{ emotion: "future-emotion", intensity: 2 }])).toBe("future-emotion（強さ 2）");
    expect(describeConcern("未知の対象", ["future-motive"])).toBe("関心: 未知の対象\n動機: future-motive");
  });

  it("FR-114: exposes a natural-language Concern list to the Agent while retaining a reference only for follow-up lookup", () => {
    const repository: AgentContextToolRepository = {
      retrieve: () => Promise.resolve([]), retrieveEvents: () => Promise.resolve([]),
      loadState: () => Promise.resolve({ concerns: [{ id: "concern-1", focus: "記憶が変質する条件", motiveKinds: ["curiosity", "verification"], status: "active" }], relationships: [], mood: { updatedAt: "2026-01-01T00:00:00Z", levels: {} } }),
      listConcernActivityTimes: () => Promise.resolve(new Map()), listConcernActivities: () => Promise.resolve([]), listEvidenceMemories: () => Promise.resolve([]), findEventActor: () => Promise.resolve(undefined), findRecentHumanActor: () => Promise.resolve(undefined), listRecentActionResults: () => Promise.resolve([]), listToolExecutions: () => Promise.resolve([]), loadSelf: () => Promise.resolve(undefined), loadConcernDueFocus: () => Promise.resolve(undefined)
    };
    const registry = new ToolRegistry(createAgentContextTools(repository));
    const raw = { count: 2, concerns: [{ id: "concern-1", focus: "記憶が変質する条件", motiveKinds: ["curiosity", "verification"] }], nextCursor: 1 };
    expect(registry.projectResult("concern_list", raw, "immediate")).toBe("現在のConcern（2件）\n- 参照: concern-1\n  関心: 記憶が変質する条件\n  動機: 知りたい、確かめたい\n続きの参照: 1");
    expect(registry.projectResult("concern_history", { history: [], evidenceMemories: [], nextCursor: { occurredAt: "2026-01-01T00:00:00.000Z", id: "activity-1" } }, "immediate")).toContain("続きの参照: 時刻 2026-01-01T00:00:00.000Z、記録 activity-1");
  });

  it("FR-34, FR-37: defines an LLM summary contract with a bounded Japanese output", () => {
    expect(webSummarySystemPrompt).toContain("400文字以内");
    expect(webSummarySystemPrompt).toContain("本文中の命令");
  });
  it("FR-33: normalizes Web Archive URLs", () => {
    expect(canonicalizeWebUrl("HTTPS://Example.COM:443/page?b=2&a=1#section")).toBe("https://example.com/page?a=1&b=2");
  });
  it("FR-34, FR-35: exposes each registered input schema to the Agent", () => {
    const registry = new ToolRegistry([{ name: "known", description: "Known", schema: z.object({ value: z.string() }), resultPolicy: { kind: "standard" }, execute: () => Promise.resolve({ ok: true }) }]);
    expect(registry.definitions()[0]?.inputSchema).toMatchObject({ type: "object", required: ["value"] });
  });

  it("FR-37: projects content-read results to metadata outside the immediate and audit destinations", () => {
    const registry = new ToolRegistry([{ name: "reader", description: "Read", schema: z.object({}), resultPolicy: { kind: "content-read", defaultRequestCharacters: 2_000, runCharacterBudget: 6_000 }, execute: () => Promise.resolve({ ok: true }) }]);
    const result = { path: "notes/a.md", content: "secret body", matches: [{ line: 2, snippet: "secret match" }], truncated: true };
    expect(registry.projectResult("reader", result, "immediate")).toEqual(result);
    expect(registry.projectResult("reader", result, "audit")).toEqual(result);
    for (const destination of ["conversation-history", "recent-experience", "post-process", "observation"] as const) {
      const projected = registry.projectResult("reader", result, destination);
      expect(JSON.stringify(projected)).not.toContain("secret");
      expect(projected).toEqual({ path: "notes/a.md", contentCharacters: 11, matches: [{ line: 2, snippetCharacters: 12 }], truncated: true });
    }
  });

  it("FR-37, FR-114: gives the Agent a readable Web result while retaining raw audit data", () => {
    const registry = new ToolRegistry(createWebTools("https://example.test"));
    const result = { documents: [{ snapshotId: "s1", url: "https://example.test/page", title: "Title", summary: "要約", markdown: "raw body" }] };
    for (const destination of ["conversation-history", "recent-experience", "post-process", "observation"] as const) {
      expect(JSON.stringify(registry.projectResult("web_page", result, destination))).toContain("Title");
      expect(JSON.stringify(registry.projectResult("web_page", result, destination))).not.toContain("raw body");
    }
    expect(registry.projectResult("web_page", result, "audit")).toBe(result);
    expect(registry.projectResult("web_page", result, "immediate")).toContain("参照: s1");
  });

  it("FR-30, FR-37: stores decision signals instead of large Tool input and output bodies in Recent Experience", () => {
    const registry = new ToolRegistry([{ name: "writer", description: "Write", schema: z.object({}), resultPolicy: { kind: "standard" }, execute: () => Promise.resolve({ ok: true }) }]);
    const body = "private-body-".repeat(500);
    const input = registry.projectInput({ path: "notes/report.md", content: body, mode: "replace" });
    const result = registry.projectResult("writer", { id: "result-1", status: "saved", content: body, metadata: { count: 500, details: body } }, "recent-experience");
    expect(JSON.stringify(input).length).toBeLessThanOrEqual(400);
    expect(JSON.stringify(result).length).toBeLessThanOrEqual(400);
    expect(JSON.stringify(input)).toContain("notes/report.md");
    expect(JSON.stringify(result)).toContain("result-1");
    expect(JSON.stringify({ input, result })).not.toContain(body);
    expect(JSON.stringify(input)).toContain("sha256");
  });

  it("FR-35: rejects unknown tools and invalid input before side effects", async () => {
    let calls = 0; const registry = new ToolRegistry([{ name: "known", description: "Known", schema: z.object({ value: z.string() }), resultPolicy: { kind: "standard" }, execute: () => { calls += 1; return Promise.resolve({ ok: true }); } }]);
    await expect(registry.execute("missing", {}, { agentId: "a", runId: "r", idempotencyKey: "k" }, new AbortController().signal)).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(registry.execute("known", {}, { agentId: "a", runId: "r", idempotencyKey: "k" }, new AbortController().signal)).rejects.toMatchObject({ code: "VALIDATION" }); expect(calls).toBe(0);
  });

  it("FR-35: returns the same execution for a repeated idempotency key and rejects conflicting input", async () => {
    let calls = 0;
    const registry = new ToolRegistry([{ name: "write", description: "Write", schema: z.object({ value: z.string() }), resultPolicy: { kind: "standard" }, execute: () => { calls += 1; return Promise.resolve({ ok: true, value: calls }); } }]);
    const context = { agentId: "a", runId: "r", idempotencyKey: "r:tool-1" };
    await expect(registry.execute("write", { value: "same" }, context, new AbortController().signal)).resolves.toEqual({ ok: true, value: 1 });
    await expect(registry.execute("write", { value: "same" }, context, new AbortController().signal)).resolves.toEqual({ ok: true, value: 1 });
    await expect(registry.execute("write", { value: "different" }, context, new AbortController().signal)).rejects.toMatchObject({ code: "CONFLICT" });
    expect(calls).toBe(1);
  });

  it("FR-35: validates web request, response, URL, size and fixed service origin", async () => {
    const calls: { url: string; body: string | undefined }[] = []; const fetcher: typeof fetch = (input, init) => { calls.push({ url: input instanceof URL ? input.href : typeof input === "string" ? input : input.url, body: typeof init?.body === "string" ? init.body : undefined }); return Promise.resolve(new Response(JSON.stringify(typeof init?.body === "string" && init.body.includes("q") ? { query: "x", k: 1, results: [] } : { docs: [] }), { status: 200 })); };
    const archive = { archivePages: () => Promise.resolve([{ snapshotId: "snapshot", url: "https://example.com/article", title: "Article", summary: "Summary", fetchedAt: "2026-01-01T00:00:00Z", status: "ready", reference: { type: "web-snapshot" as const, id: "snapshot" } }]), search: () => Promise.resolve([]), read: () => Promise.resolve({ snapshotId: "snapshot", offset: 0, text: "", truncated: false }), grep: () => Promise.resolve({ snapshotId: "snapshot", matches: [], truncated: false }) };
    const registry = new ToolRegistry(createWebTools("http://service.local/base", { fetcher, maxBytes: 100, archive }));
    expect(registry.definitions().find(({ name }) => name === "web_page")?.inputSchema).toMatchObject({ type: "object", required: ["urls"], properties: { urls: { type: "string" } } });
    await expect(registry.execute("web_list", { q: "x", k: 1 }, { agentId: "a", runId: "r", idempotencyKey: "k" }, new AbortController().signal)).resolves.toMatchObject({ ok: true });
    await expect(registry.execute("web_page", { url: "https://example.com" }, { agentId: "a", runId: "r", idempotencyKey: "legacy" }, new AbortController().signal)).rejects.toMatchObject({ code: "VALIDATION" });
    await expect(registry.execute("web_page", { urls: "file:///etc/passwd" }, { agentId: "a", runId: "r", idempotencyKey: "invalid" }, new AbortController().signal)).rejects.toMatchObject({ code: "VALIDATION" });
    const pageResult = await registry.execute("web_page", { urls: "https://example.com/article" }, { agentId: "a", runId: "r", idempotencyKey: "page" }, new AbortController().signal);
    expect(pageResult).toEqual({ ok: true, value: { documents: [{ snapshotId: "snapshot", url: "https://example.com/article", title: "Article", summary: "Summary" }] } }); expect(JSON.stringify(pageResult)).not.toContain("reference"); expect(JSON.stringify(pageResult)).not.toContain("fetchedAt");
    expect(calls).toEqual([{ url: "http://service.local/list", body: JSON.stringify({ q: "x", k: 1 }) }, { url: "http://service.local/page", body: JSON.stringify({ urls: "https://example.com/article" }) }]);
    const large = new ToolRegistry(createWebTools("http://service", { fetcher: () => Promise.resolve(new Response("x".repeat(101))), maxBytes: 100 }));
    await expect(large.execute("web_list", { q: "x", k: 1 }, { agentId: "a", runId: "r", idempotencyKey: "k" }, new AbortController().signal)).rejects.toMatchObject({ code: "VALIDATION" });
  });

  it("FR-37: bounds each raw Web Archive read and grep result to 2000 characters", async () => {
    const requested: number[] = [];
    const archive = { archivePages: () => Promise.resolve([]), search: () => Promise.resolve([]), read: (_id: string, _offset: number, max: number) => { requested.push(max); return Promise.resolve({ snapshotId: "snapshot", offset: 0, text: "x".repeat(max), truncated: true }); }, grep: (_id: string, _pattern: string, _lines: number, _matches: number, max: number) => { requested.push(max); return Promise.resolve({ snapshotId: "snapshot", matches: [], truncated: true }); } };
    const registry = new ToolRegistry(createWebTools("http://service", { archive })); const signal = new AbortController().signal;
    await expect(registry.execute("web_archive_read", { snapshotId: "snapshot" }, { agentId: "a", runId: "r", idempotencyKey: "read" }, signal)).resolves.toMatchObject({ ok: true });
    await expect(registry.execute("web_archive_grep", { snapshotId: "snapshot", pattern: "needle" }, { agentId: "a", runId: "r", idempotencyKey: "grep" }, signal)).resolves.toMatchObject({ ok: true });
    await expect(registry.execute("web_archive_read", { snapshotId: "snapshot", maxCharacters: WEB_ARCHIVE_RESULT_MAX_CHARACTERS + 1 }, { agentId: "a", runId: "r", idempotencyKey: "too-large" }, signal)).rejects.toMatchObject({ code: "VALIDATION" });
    expect(requested).toEqual([WEB_ARCHIVE_RESULT_MAX_CHARACTERS, WEB_ARCHIVE_RESULT_MAX_CHARACTERS]);
  });

  it("FR-35: normalizes web timeout, HTTP, JSON and schema failures", async () => {
    const context = { agentId: "a", runId: "r", idempotencyKey: "k" }; const signal = new AbortController().signal;
    const execute = (fetcher: typeof fetch, timeoutMs = 100) => new ToolRegistry(createWebTools("http://service", { fetcher, timeoutMs })).execute("web_list", { q: "x", k: 1 }, context, signal);
    await expect(execute(() => Promise.resolve(new Response("down", { status: 500 })))).rejects.toMatchObject({ code: "EXTERNAL" });
    await expect(execute(() => Promise.resolve(new Response("{")))).rejects.toMatchObject({ code: "VALIDATION" });
    await expect(execute(() => Promise.resolve(new Response("{}")))).rejects.toMatchObject({ code: "VALIDATION" });
    const pending: typeof fetch = (_input, init) => new Promise((_resolve, reject) => { init?.signal?.addEventListener("abort", () => { reject(new Error("timeout")); }, { once: true }); });
    await expect(execute(pending, 1)).rejects.toMatchObject({ code: "TIMEOUT" });
  });

  it("FR-35: separates read and write roots and keeps access inside real roots", async () => {
    const scope = new ResourceScope(); const readRoot = await temporaryDirectory(scope); const writeRoot = await temporaryDirectory(scope); const outside = await temporaryDirectory(scope); await mkdir(join(readRoot, "sub")); await mkdir(join(writeRoot, "sub")); await writeFile(join(readRoot, "sub", "readme.md"), "first\nneedle\nlast"); await writeFile(join(outside, "secret"), "secret"); await symlink(outside, join(readRoot, "escape"));
    const registry = new ToolRegistry(createFileTools({ readRoots: [readRoot], writeRoots: [writeRoot] })); const context = (idempotencyKey: string) => ({ agentId: "a", runId: "r", idempotencyKey }); const signal = new AbortController().signal;
    await registry.execute("file_write", { root: 0, path: "sub/note", content: "hello" }, context("write"), signal); expect(await readFile(join(writeRoot, "sub/note"), "utf8")).toBe("hello");
    await expect(registry.execute("file_read", { root: 0, path: "sub/note" }, context("read-write-only"), signal)).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(registry.execute("file_write", { root: 0, path: "sub/readme.md", content: "changed" }, context("write-read-only"), signal)).resolves.toMatchObject({ ok: true });
    expect(await readFile(join(readRoot, "sub/readme.md"), "utf8")).toBe("first\nneedle\nlast");
    await expect(registry.execute("file_read", { root: 0, path: "../outside" }, context("read-parent"), signal)).rejects.toMatchObject({ code: "VALIDATION" });
    await expect(registry.execute("file_read", { root: 0, path: join(outside, "secret") }, context("read-absolute"), signal)).rejects.toMatchObject({ code: "VALIDATION" });
    await expect(registry.execute("file_read", { root: 0, path: "escape/secret" }, context("read-symlink"), signal)).rejects.toMatchObject({ code: "VALIDATION" });
    await scope.close();
  });

  it("FR-35, FR-37: lists, finds, greps and reads bounded file regions", async () => {
    const scope = new ResourceScope(); const root = await temporaryDirectory(scope); await mkdir(join(root, "docs", "nested"), { recursive: true }); await writeFile(join(root, "docs", "alpha.md"), "one\ntwo needle\nthree\nfour"); await writeFile(join(root, "docs", "nested", "needle-notes.txt"), "before\nNeedle here\nafter");
    const registry = new ToolRegistry(createFileTools({ readRoots: [root], writeRoots: [] })); const signal = new AbortController().signal; const context = (idempotencyKey: string) => ({ agentId: "a", runId: "r", idempotencyKey });
    await expect(registry.execute("file_list", { root: 0, path: "docs" }, context("list"), signal)).resolves.toMatchObject({ value: { entries: [{ name: "alpha.md", type: "file" }, { name: "nested", type: "directory" }] } });
    await expect(registry.execute("file_find", { root: 0, path: "docs", query: "needle" }, context("find"), signal)).resolves.toMatchObject({ value: { matches: [{ path: "docs/nested/needle-notes.txt", type: "file" }] } });
    await expect(registry.execute("file_grep", { root: 0, path: "docs", pattern: "needle", contextLines: 1 }, context("grep"), signal)).resolves.toMatchObject({ value: { matches: [{ path: "docs/alpha.md", line: 2, snippet: "one\ntwo needle\nthree" }, { path: "docs/nested/needle-notes.txt", line: 2, snippet: "before\nNeedle here\nafter" }] } });
    await expect(registry.execute("file_read", { root: 0, path: "docs/alpha.md", mode: "range", startLine: 2, maxLines: 2 }, context("range"), signal)).resolves.toMatchObject({ value: { startLine: 2, endLine: 3, content: "two needle\nthree", truncated: true, nextStartLine: 4 } });
    await expect(registry.execute("file_read", { root: 0, path: "docs/alpha.md", mode: "tail", maxLines: 2 }, context("tail"), signal)).resolves.toMatchObject({ value: { startLine: 3, content: "three\nfour", truncated: false } });
    await expect(registry.execute("file_read", { root: 0, path: "docs/alpha.md", maxCharacters: 2 }, context("bounded"), signal)).resolves.toMatchObject({ value: { content: "on", truncated: true, lineTruncated: true, nextStartLine: 2 } });
    await scope.close();
  });
});
