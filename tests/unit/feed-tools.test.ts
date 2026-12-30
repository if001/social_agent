import { describe, expect, it } from "vitest";

import { ToolRegistry } from "../../src/application/tool-registry.js";
import { parseRssFeedUrls, validateRssFeedUrl } from "../../src/config/rss-feeds.js";
import { createFeedTools, isPublicFeedAddress, parseFeedDocument, pinnedFeedLookup, type FeedTransport } from "../../src/infrastructure/tools/feed-tools.js";
import { ModelResultBudget } from "../../src/infrastructure/tools/model-result-budget.js";

const feedUrl = "https://example.test/rss";
const rss2 = '<rss version="2.0"><channel><title>Test Feed</title><item><title>First &amp; Story</title><link>https://example.test/first</link><pubDate>Tue, 30 Dec 2026 10:00:00 GMT</pubDate><description><![CDATA[<p>A <b>short</b> summary</p>]]></description></item><item><title>Second</title><link>https://example.test/second</link></item></channel></rss>';
const rss1 = '<rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#" xmlns="http://purl.org/rss/1.0/" xmlns:dc="http://purl.org/dc/elements/1.1/"><channel rdf:about="https://example.test/rss"><title>RDF Feed</title></channel><item rdf:about="https://example.test/rdf-item"><title>RDF Article</title><link>https://example.test/rdf-item</link><dc:date>2026-12-30T10:00:00Z</dc:date></item></rdf:RDF>';
const atom = '<feed xmlns="http://www.w3.org/2005/Atom"><title>Atom Feed</title><entry><title>Atom Article</title><link rel="alternate" href="https://example.test/atom" /><published>2026-12-30T10:00:00Z</published><summary>Atom summary</summary></entry></feed>';

describe("RSS/Atom feed tools", () => {
  it("FR-133, AC-42: accepts a lossless JSON URL array and rejects unsafe feed URLs", () => {
    expect(parseRssFeedUrls(JSON.stringify(["", feedUrl, `${feedUrl}?topic=a,b`, feedUrl]))).toEqual([feedUrl, `${feedUrl}?topic=a,b`]);
    expect(() => parseRssFeedUrls("not-json")).toThrow("JSON string array");
    expect(parseRssFeedUrls(JSON.stringify(["http://example.test/rss", "https://user:pass@example.test/rss", "https://example.test/rss?access_token=secret"]))).toEqual([]);
    expect(() => validateRssFeedUrl("https://user:pass@example.test/rss")).toThrow("userinfo");
    expect(() => validateRssFeedUrl("https://example.test/rss?access_token=secret")).toThrow("credential query");
    for (const parameter of ["X-Amz-Signature=abc", "X-Amz-Security-Token=abc", "X-Goog-Signature=abc", "X-Amz-Credential=abc"]) expect(() => validateRssFeedUrl(`https://example.test/rss?${parameter}`)).toThrow("credential query");
  });

  it("FR-133: parses RSS 2.0, RSS 1.0 RDF and Atom 1.0 without HTML summaries", () => {
    const two = parseFeedDocument(rss2, feedUrl);
    expect(two.title).toBe("Test Feed");
    expect(two.items).toEqual([
      { title: "First & Story", url: "https://example.test/first", publishedAt: "2026-12-30T10:00:00.000Z", summary: "A short summary" },
      { title: "Second", url: "https://example.test/second" }
    ]);
    expect(parseFeedDocument(rss1, feedUrl)).toMatchObject({ title: "RDF Feed", items: [{ title: "RDF Article", url: "https://example.test/rdf-item", publishedAt: "2026-12-30T10:00:00.000Z" }] });
    expect(parseFeedDocument(atom, feedUrl)).toMatchObject({ title: "Atom Feed", items: [{ title: "Atom Article", url: "https://example.test/atom", summary: "Atom summary" }] });
    expect(() => parseFeedDocument(`${rss2}<`, feedUrl)).toThrow("well formed");
    expect(() => parseFeedDocument(rss2.replace("First &amp; Story", "First & Story"), feedUrl)).toThrow("undeclared entity");
    expect(() => parseFeedDocument(rss2.replace('version="2.0"', "version=2.0"), feedUrl)).toThrow("malformed attributes");
    expect(() => parseFeedDocument(`${rss2}${rss2}`, feedUrl)).toThrow("not well formed");
    expect(() => parseFeedDocument(rss2.replace("First &amp; Story", "First &nbsp; Story"), feedUrl)).toThrow("undeclared entity");
    expect(parseFeedDocument(rss2.replace('version="2.0"', 'version="2.0" note="a > b"'), feedUrl).title).toBe("Test Feed");
    expect(() => parseFeedDocument(rss2.replace('version="2.0"', 'version="2.0" version="2.0"'), feedUrl)).toThrow("duplicate attribute");
    expect(() => parseFeedDocument(rss2.replace('version="2.0"', 'version="2.0"note="x"'), feedUrl)).toThrow("separated by whitespace");
    expect(() => parseFeedDocument(`junk${rss2}`, feedUrl)).toThrow("outside");
    expect(() => parseFeedDocument(`<!-- bad -- comment -->${rss2}`, feedUrl)).toThrow("comment");
  });

  it("FR-133, AC-42: feed_list and feed_read use configured URLs and carry the directed-use contract", async () => {
    const transport: FeedTransport = () => Promise.resolve({ status: 200, body: rss2, contentType: "application/rss+xml" });
    const registry = new ToolRegistry(createFeedTools({ feedUrls: [feedUrl], maxResponseBytes: 10_000, transport, now: () => new Date("2026-12-30T11:00:00Z") }));
    expect(registry.isExperienceEvidence("feed_list")).toBe(false);
    expect(registry.isExperienceEvidence("feed_read")).toBe(true);
    expect(registry.registered().find(({ name }) => name === "feed_read")?.description).toContain("方向性が決まっているConcern");
    expect(registry.registered().find(({ name }) => name === "feed_read")?.description).toContain("方向性のない自由探索");
    expect(registry.registered().find(({ name }) => name === "feed_list")?.description).toContain("web_list");
    expect(registry.registered().find(({ name }) => name === "feed_list")?.description).toContain("web_page");
    const context = { agentId: "a", runId: "run-feed", idempotencyKey: "list" }; const signal = new AbortController().signal;
    const list = await registry.execute("feed_list", {}, context, signal);
    expect(JSON.stringify(list)).toContain(feedUrl);
    const result = await registry.execute("feed_read", { url: feedUrl, limit: 1 }, { ...context, idempotencyKey: "read" }, signal);
    expect(registry.projectResult("feed_read", result.value, "immediate")).toContain("Test Feed");
    expect(result).toMatchObject({ ok: true, value: { raw: { feed: { url: feedUrl, title: "Test Feed" }, items: [{ title: "First & Story", url: "https://example.test/first" }] } } });
    expect((result.value as { model: string }).model).toContain("Test Feed");
    await expect(registry.execute("feed_read", { url: "https://other.test/rss", limit: 1 }, { ...context, idempotencyKey: "denied" }, signal)).rejects.toMatchObject({ code: "VALIDATION" });
  });

  it("FR-133, AC-42: follows only same-origin HTTPS redirects and rejects DTDs and oversized responses", async () => {
    const urls: string[] = [];
    const transport: FeedTransport = (url) => { urls.push(url.href); return Promise.resolve(url.pathname === "/rss" ? { status: 302, location: "/moved", body: "" } : { status: 200, body: rss2 }); };
    const registry = new ToolRegistry(createFeedTools({ feedUrls: [feedUrl], maxResponseBytes: 10_000, transport }));
    const context = { agentId: "a", runId: "run-redirect", idempotencyKey: "read" }; const signal = new AbortController().signal;
    await expect(registry.execute("feed_read", { url: feedUrl, limit: 1 }, context, signal)).resolves.toMatchObject({ ok: true });
    expect(urls).toEqual([feedUrl, "https://example.test/moved"]);

    const evil: FeedTransport = () => Promise.resolve({ status: 302, location: "https://evil.test/rss", body: "" });
    await expect(new ToolRegistry(createFeedTools({ feedUrls: [feedUrl], maxResponseBytes: 10_000, transport: evil })).execute("feed_read", { url: feedUrl, limit: 1 }, { ...context, idempotencyKey: "evil" }, signal)).rejects.toMatchObject({ code: "VALIDATION" });
    const secretRedirect: FeedTransport = () => Promise.resolve({ status: 302, location: "/rss?access_token=supersecret", body: "" });
    await expect(new ToolRegistry(createFeedTools({ feedUrls: [feedUrl], maxResponseBytes: 10_000, transport: secretRedirect })).execute("feed_read", { url: feedUrl, limit: 1 }, { ...context, idempotencyKey: "secret-redirect" }, signal)).rejects.toMatchObject({ code: "VALIDATION" });
    const userinfoRedirect: FeedTransport = () => Promise.resolve({ status: 302, location: "https://user:pass@example.test/rss", body: "" });
    await expect(new ToolRegistry(createFeedTools({ feedUrls: [feedUrl], maxResponseBytes: 10_000, transport: userinfoRedirect })).execute("feed_read", { url: feedUrl, limit: 1 }, { ...context, idempotencyKey: "userinfo-redirect" }, signal)).rejects.toMatchObject({ code: "VALIDATION" });
    const dtd: FeedTransport = () => Promise.resolve({ status: 200, body: '<!DOCTYPE x [<!ENTITY a "b">]><rss><channel><title>x</title></channel></rss>' });
    await expect(new ToolRegistry(createFeedTools({ feedUrls: [feedUrl], maxResponseBytes: 10_000, transport: dtd })).execute("feed_read", { url: feedUrl, limit: 1 }, { ...context, idempotencyKey: "dtd" }, signal)).rejects.toMatchObject({ code: "VALIDATION" });
    const large: FeedTransport = () => Promise.resolve({ status: 200, body: `<rss><channel><title>${"x".repeat(200)}</title></channel></rss>` });
    await expect(new ToolRegistry(createFeedTools({ feedUrls: [feedUrl], maxResponseBytes: 50, transport: large })).execute("feed_read", { url: feedUrl, limit: 1 }, { ...context, idempotencyKey: "large" }, signal)).rejects.toMatchObject({ code: "LIMIT_EXCEEDED" });
  });

  it("FR-133: rejects loopback/private IP ranges", () => {
    for (const address of ["127.0.0.1", "10.0.0.1", "172.16.0.1", "192.168.1.1", "169.254.1.1", "::1", "fe80::1", "fd00::1", "ff02::1", "2002:7f00:1::", "::ffff:7f00:1", "2001:db8::1", "2001:2::1", "3fff::1", "2001:10::1", "5f00::1"]) expect(isPublicFeedAddress(address)).toBe(false);
    for (const address of ["8.8.8.8", "1.1.1.1", "2606:4700:4700::1111", "[2606:4700:4700::1111]", "::ffff:808:808"]) expect(isPublicFeedAddress(address)).toBe(true);
  });

  it("FR-133, AC-42: pins the validated DNS result for the socket lookup instead of allowing rebinding", async () => {
    const addresses = [{ address: "93.184.216.34", family: 4 }, { address: "2606:2800:220:1:248:1893:25c8:1946", family: 6 }];
    const lookup = pinnedFeedLookup(addresses) as unknown as (hostname: string, options: Record<string, unknown>, callback: (...args: unknown[]) => void) => void;
    const all = await new Promise<unknown>((resolve) => { lookup("rebind.example.test", { all: true }, (_error, value) => { resolve(value); }); });
    const single = await new Promise<unknown>((resolve) => { lookup("rebind.example.test", {}, (_error, address, family) => { resolve(address === "93.184.216.34" && family === 4); }); });
    expect(all).toEqual(addresses);
    expect(single).toBe(true);
  });

  it("FR-35, FR-37, FR-114: bounds successes per call and by Run, retaining full raw data in audit", async () => {
    const transport: FeedTransport = () => Promise.resolve({ status: 200, body: rss2 });
    const registry = new ToolRegistry(createFeedTools({ feedUrls: [feedUrl], maxResponseBytes: 10_000, transport, maxModelResultCharacters: 100 }));
    const first = await registry.execute("feed_read", { url: feedUrl, limit: 2 }, { agentId: "a", runId: "budget-run", idempotencyKey: "one" }, new AbortController().signal);
    expect((first.value as { model: string }).model).toContain("[truncated:");
    expect((first.value as { model: string }).model.length).toBeLessThanOrEqual(100);
    expect((first.value as { raw: { items: unknown[] } }).raw.items).toHaveLength(2);
    expect(JSON.stringify((first.value as { raw: unknown }).raw)).toContain("First & Story");

    const tight = new ToolRegistry(createFeedTools({ feedUrls: [feedUrl], maxResponseBytes: 10_000, transport, maxModelResultCharacters: 100, resultBudget: new ModelResultBudget(200) }));
    await tight.execute("feed_read", { url: feedUrl, limit: 2 }, { agentId: "a", runId: "total-run", idempotencyKey: "one" }, new AbortController().signal);
    const second = await tight.execute("feed_read", { url: feedUrl, limit: 1 }, { agentId: "a", runId: "total-run", idempotencyKey: "two" }, new AbortController().signal);
    expect((second.value as { model: string }).model).toContain("omittedCharacters=");
  });

  it("FR-35, FR-37: fails before fetching RSS when the remaining budget cannot hold the required truncation signal", async () => {
    let transportCalls = 0;
    const transport: FeedTransport = () => { transportCalls += 1; return Promise.resolve({ status: 200, body: rss2 }); };
    const registry = new ToolRegistry(createFeedTools({ feedUrls: [feedUrl], maxResponseBytes: 10_000, transport, resultBudget: new ModelResultBudget(5) }));
    await expect(registry.execute("feed_read", { url: feedUrl, limit: 1 }, { agentId: "a", runId: "tiny", idempotencyKey: "read" }, new AbortController().signal)).rejects.toMatchObject({ code: "LIMIT_EXCEEDED" });
    expect(transportCalls).toBe(0);
  });


  it("FR-37: serializes concurrent same-Run feeds so both cannot pass budget preflight before the first fetch consumes it", async () => {
    let transportCalls = 0;
    const transport: FeedTransport = async () => { transportCalls += 1; await new Promise((resolve) => setTimeout(resolve, 20)); return { status: 200, body: rss2 }; };
    const registry = new ToolRegistry(createFeedTools({ feedUrls: [feedUrl], maxResponseBytes: 10_000, transport, maxModelResultCharacters: 100, resultBudget: new ModelResultBudget(100) }));
    const signal = new AbortController().signal;
    const results = await Promise.allSettled([
      registry.execute("feed_read", { url: feedUrl, limit: 2 }, { agentId: "a", runId: "concurrent-run", idempotencyKey: "one" }, signal),
      registry.execute("feed_read", { url: feedUrl, limit: 2 }, { agentId: "a", runId: "concurrent-run", idempotencyKey: "two" }, signal)
    ]);
    expect(transportCalls).toBe(1);
    expect(results[0].status).toBe("fulfilled");
    expect(results[1].status).toBe("rejected");
    if (results[1].status === "rejected") expect(results[1].reason).toMatchObject({ code: "LIMIT_EXCEEDED" });
  });

});
