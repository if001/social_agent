import { lookup as dnsLookup } from "node:dns/promises";
import { request as httpsRequest } from "node:https";
import { isIP, type LookupFunction } from "node:net";
import { z } from "zod";

import type { RegisteredTool } from "../../application/tool-registry.js";
import { DomainError } from "../../domain/contracts.js";
import { noopLogger, type Logger } from "../../observability/logger.js";
import { validateRssFeedUrl } from "../../config/rss-feeds.js";
import { assertModelResultCapacity, boundToolResult, modelFromBoundedToolResult } from "./bounded-tool-result.js";
import { ModelResultBudget } from "./model-result-budget.js";

export type FeedItem = {
  readonly title: string;
  readonly url: string;
  readonly publishedAt?: string;
  readonly summary?: string;
};
export type ParsedFeed = { readonly title?: string; readonly items: readonly FeedItem[] };
export type FeedTransportResponse = { readonly status: number; readonly location?: string; readonly contentType?: string; readonly body: string };
export type FeedTransport = (url: URL, signal: AbortSignal, maxBytes: number) => Promise<FeedTransportResponse>;

export type FeedToolOptions = {
  readonly feedUrls: readonly string[];
  readonly maxResponseBytes: number;
  readonly timeoutMs?: number;
  readonly maxModelResultCharacters?: number;
  readonly resultBudget?: ModelResultBudget;
  readonly transport?: FeedTransport;
  readonly logger?: Logger;
  readonly now?: () => Date;
};

const TOOL_DESCRIPTION = "設定済みRSS/Atom購読先の新着一覧を取得する。方向性が決まっているConcernの探索、idle Eventでのテーマが定まったニュース調査、会話の話題作りに使う。方向性のない自由探索、一般的なWeb検索、用語の調査、記事本文の取得には使わない。検索はweb_list、本文の取得・保存はweb_pageを使う。";

function normalizeText(value: string): string {
  return value.replace(/<script\b[\s\S]*?<\/script>/giu, " ").replace(/<style\b[\s\S]*?<\/style>/giu, " ").replace(/<[^>]*>/gu, " ").replace(/&nbsp;/giu, " ").replace(/\s+/gu, " ").trim();
}

function decodeXmlEntities(value: string): string {
  const named: Readonly<Record<string, string>> = { amp: "&", lt: "<", gt: ">", quot: "\"", apos: "'", nbsp: " " };
  return value.replace(/&(#x[0-9a-f]+|#\d+|[a-z][a-z0-9]+);/giu, (whole, entity: string) => {
    if (entity.startsWith("#x") || entity.startsWith("#X")) return String.fromCodePoint(Number.parseInt(entity.slice(2), 16));
    if (entity.startsWith("#")) return String.fromCodePoint(Number.parseInt(entity.slice(1), 10));
    return named[entity.toLowerCase()] ?? whole;
  });
}

function xmlText(value: string): string {
  const withoutComments = value.replace(/<!--[\s\S]*?-->/gu, " ");
  const parts = withoutComments.split(/(<!\[CDATA\[[\s\S]*?\]\]>)/gu);
  return normalizeText(parts.map((part) => part.startsWith("<![CDATA[") ? part.slice(9, -3) : decodeXmlEntities(part)).join(" "));
}

function escapeRegex(value: string): string { return value.replace(/[.*+?^${}()|[\]\\]/gu, "\\$&"); }

function firstElementText(xml: string, names: readonly string[]): string | undefined {
  for (const name of names) {
    const match = new RegExp(`<${escapeRegex(name)}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/${escapeRegex(name)}>`, "iu").exec(xml);
    if (match !== null) {
      const text = xmlText(match[1] ?? "").trim();
      if (text !== "") return text;
    }
  }
  return undefined;
}

function firstAttribute(attributes: string, name: string): string | undefined {
  const match = new RegExp(`(?:^|\\s)${escapeRegex(name)}\\s*=\\s*(["'])([\\s\\S]*?)\\1`, "iu").exec(attributes);
  return match?.[2] === undefined ? undefined : decodeXmlEntities(match[2]).trim();
}

function itemUrl(item: string, baseUrl: string, atom: boolean): string | undefined {
  const candidates: string[] = [];
  if (atom) {
    for (const match of item.matchAll(/<link\b([^>]*?)\/?>/giu)) {
      const attrs = match[1] ?? "";
      const rel = firstAttribute(attrs, "rel")?.toLowerCase();
      const href = firstAttribute(attrs, "href");
      if (href !== undefined && (rel === undefined || rel === "alternate")) candidates.push(href);
    }
  } else {
    const link = firstElementText(item, ["link"]);
    if (link !== undefined) candidates.push(link);
    const about = /^<item\b([^>]*)>/iu.exec(item)?.[1];
    const rdfAbout = about === undefined ? undefined : firstAttribute(about, "rdf:about");
    if (rdfAbout !== undefined) candidates.push(rdfAbout);
  }
  for (const candidate of candidates) {
    try {
      const url = new URL(candidate, baseUrl);
      if (url.protocol === "https:") return url.href;
    } catch { /* skip an invalid item link rather than the whole feed */ }
  }
  return undefined;
}

function toIsoDate(value: string | undefined): string | undefined {
  if (value === undefined) return undefined;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? undefined : date.toISOString();
}

function validateXmlStructure(xml: string): void {
  if (/<!DOCTYPE|<!ENTITY/iu.test(xml)) throw new DomainError("VALIDATION", "Feed XML must not contain a DTD or entity declaration");
  const validateEntities = (text: string) => {
    if (/&(?!(?:amp|lt|gt|quot|apos|#\d+|#x[0-9a-f]+);)/iu.test(text)) throw new DomainError("VALIDATION", "Feed XML has an undeclared entity");
  };
  const stack: string[] = [];
  let elements = 0;
  let roots = 0;
  let position = 0;
  let textStart = 0;
  const flushText = (end: number) => {
    const text = xml.slice(textStart, end);
    if (stack.length === 0 && text.trim() !== "") throw new DomainError("VALIDATION", "Feed XML has text outside its single root element");
    validateEntities(text);
  };
  while (position < xml.length) {
    const openingIndex = xml.indexOf("<", position);
    if (openingIndex === -1) { flushText(xml.length); break; }
    flushText(openingIndex);
    if (xml.startsWith("<!--", openingIndex)) {
      const end = xml.indexOf("-->", openingIndex + 4);
      if (end === -1) throw new DomainError("VALIDATION", "Feed XML has an unclosed comment");
      const body = xml.slice(openingIndex + 4, end);
      if (body.includes("--") || body.endsWith("-")) throw new DomainError("VALIDATION", "Feed XML comment is not well formed");
      position = end + 3; textStart = position; continue;
    }
    if (xml.startsWith("<![CDATA[", openingIndex)) {
      const end = xml.indexOf("]]>", openingIndex + 9);
      if (end === -1) throw new DomainError("VALIDATION", "Feed XML has an unclosed CDATA section");
      position = end + 3; textStart = position; continue;
    }
    if (xml.startsWith("<?", openingIndex)) {
      const end = xml.indexOf("?>", openingIndex + 2);
      if (end === -1) throw new DomainError("VALIDATION", "Feed XML has an unclosed processing instruction");
      position = end + 2; textStart = position; continue;
    }
    if (xml.startsWith("<!", openingIndex)) throw new DomainError("VALIDATION", "Feed XML has an unsupported declaration");
    let quote: string | undefined;
    let end = openingIndex + 1;
    for (; end < xml.length; end += 1) {
      const character = xml[end];
      if (quote !== undefined) { if (character === quote) quote = undefined; continue; }
      if (character === '"' || character === "'") quote = character;
      else if (character === ">") break;
    }
    if (end >= xml.length) throw new DomainError("VALIDATION", "Feed XML is not well formed");
    const token = xml.slice(openingIndex, end + 1);
    const closing = /^<\s*\/\s*([^\s>]+)\s*>$/u.exec(token);
    if (closing !== null) {
      if (stack.pop() !== (closing[1]?.toLowerCase() ?? "")) throw new DomainError("VALIDATION", "Feed XML is not well formed");
    } else {
      const opening = /^<\s*([^\s/>]+)/u.exec(token);
      if (opening === null) throw new DomainError("VALIDATION", "Feed XML is not well formed");
      const name = opening[1]?.toLowerCase() ?? "";
      const selfClosing = /\/\s*>$/u.test(token);
      const rawAttributes = token.slice(opening[0].length, token.length - 1).replace(/\/\s*$/u, "").trim();
      const seenAttributes = new Set<string>();
      let at = 0;
      while (at < rawAttributes.length) {
        const spacingStart = at;
        while (at < rawAttributes.length && /\s/u.test(rawAttributes[at] ?? "")) at += 1;
        if (at >= rawAttributes.length) break;
        if (at === spacingStart && at !== 0) throw new DomainError("VALIDATION", "Feed XML attributes must be separated by whitespace");
        const nameMatch = /^[A-Za-z_:][A-Za-z0-9_.:-]*/u.exec(rawAttributes.slice(at));
        if (nameMatch === null) throw new DomainError("VALIDATION", "Feed XML has malformed attributes");
        const attributeName = nameMatch[0];
        if (seenAttributes.has(attributeName)) throw new DomainError("VALIDATION", "Feed XML has a duplicate attribute");
        seenAttributes.add(attributeName);
        at += attributeName.length;
        while (at < rawAttributes.length && /\s/u.test(rawAttributes[at] ?? "")) at += 1;
        if (rawAttributes[at] !== "=") throw new DomainError("VALIDATION", "Feed XML has malformed attributes");
        at += 1;
        while (at < rawAttributes.length && /\s/u.test(rawAttributes[at] ?? "")) at += 1;
        const attributeQuote = rawAttributes[at];
        if (attributeQuote !== '"' && attributeQuote !== "'") throw new DomainError("VALIDATION", "Feed XML has malformed attributes");
        at += 1;
        const valueEnd = rawAttributes.indexOf(attributeQuote, at);
        if (valueEnd === -1) throw new DomainError("VALIDATION", "Feed XML has malformed attributes");
        const attributeValue = rawAttributes.slice(at, valueEnd);
        if (attributeValue.includes("<")) throw new DomainError("VALIDATION", "Feed XML has malformed attributes");
        validateEntities(attributeValue);
        at = valueEnd + 1;
      }
      if (stack.length === 0) roots += 1;
      elements += 1;
      if (elements > 5_000) throw new DomainError("LIMIT_EXCEEDED", "Feed XML has too many elements");
      if (!selfClosing) {
        stack.push(name);
        if (stack.length > 32) throw new DomainError("LIMIT_EXCEEDED", "Feed XML is too deep");
      }
    }
    position = end + 1; textStart = position;
  }
  if (stack.length !== 0 || roots !== 1) throw new DomainError("VALIDATION", "Feed XML is not well formed");
}

export function parseFeedDocument(xmlInput: string, feedUrl: string, maxItems = 20): ParsedFeed {
  const xml = xmlInput.replace(/^\uFEFF/u, "").trim();
  validateXmlStructure(xml);
  const rss = /<rss\b/iu.test(xml); const atom = /<feed\b/iu.test(xml); const rdf = /<rdf:RDF\b/iu.test(xml);
  if (!rss && !atom && !rdf) throw new DomainError("VALIDATION", "Feed XML has no RSS 1.0, RSS 2.0 or Atom root");
  const blocks = [...xml.matchAll(atom ? /<entry\b[^>]*>[\s\S]*?<\/entry>/giu : /<item\b[^>]*>[\s\S]*?<\/item>/giu)].map((match) => match[0]);
  const items: FeedItem[] = [];
  for (const block of blocks) {
    const title = firstElementText(block, ["title"]) ?? firstAttribute(block.match(/^<entry\b([^>]*)>/iu)?.[1] ?? "", "title");
    const url = itemUrl(block, feedUrl, atom);
    if (title === undefined || url === undefined) continue;
    const rawDate = atom ? firstElementText(block, ["published", "updated"]) : firstElementText(block, ["pubDate", "dc:date"]);
    const publishedAt = toIsoDate(rawDate);
    const rawSummary = atom ? firstElementText(block, ["summary", "content"]) : firstElementText(block, ["description"]);
    const summary = rawSummary === undefined ? undefined : rawSummary.slice(0, 500);
    items.push({ title: title.slice(0, 300), url, ...(publishedAt === undefined ? {} : { publishedAt }), ...(summary === undefined || summary === "" ? {} : { summary }) });
    if (items.length >= maxItems) break;
  }
  const titleXml = rss || rdf ? (xml.split(/<item\b/iu)[0] ?? xml) : (xml.split(/<entry\b/iu)[0] ?? xml);
  const title = firstElementText(titleXml, ["title"]);
  return { ...(title === undefined ? {} : { title }), items };
}

/** True only for a globally routable address (loopback, private, link-local, multicast and documentation ranges are rejected). */
function ipv4Public(words: readonly number[]): boolean {
  const [a = 0, b = 0, c = 0] = words;
  if (a === 0 || a === 10 || a === 127) return false;
  if (a === 100 && b >= 64 && b <= 127) return false;
  if (a === 169 && b === 254) return false;
  if (a === 172 && b >= 16 && b <= 31) return false;
  if (a === 192 && b === 168) return false;
  if (a === 192 && b === 0 && c === 0) return false;
  if (a === 192 && b === 0 && c === 2) return false;
  if (a === 198 && (b === 18 || b === 19)) return false;
  if (a === 198 && b === 51 && c === 100) return false;
  if (a === 203 && b === 0 && c === 113) return false;
  return a >= 1 && a <= 223 && !(a === 224 || a >= 240);
}

function ipv6Words(value: string): readonly number[] | undefined {
  let address = value.toLowerCase();
  if (address.includes("%")) return undefined;
  if (address.includes(".")) {
    const separator = address.lastIndexOf(":");
    const ipv4 = address.slice(separator + 1).split(".").map(Number);
    if (separator < 0 || ipv4.length !== 4 || ipv4.some((part) => !Number.isInteger(part) || part < 0 || part > 255)) return undefined;
    const [a = 0, b = 0, c = 0, d = 0] = ipv4;
    address = `${address.slice(0, separator + 1)}${((a << 8) | b).toString(16)}:${((c << 8) | d).toString(16)}`;
  }
  const halves = address.split("::");
  if (halves.length > 2) return undefined;
  const left = halves[0] === "" ? [] : halves[0]?.split(":") ?? [];
  const right = halves.length === 2 && halves[1] !== "" ? halves[1]?.split(":") ?? [] : [];
  const missing = 8 - left.length - right.length;
  if (missing < 0 || (halves.length === 1 && missing !== 0)) return undefined;
  const parts = [...left, ...Array<string>(halves.length === 2 ? missing : 0).fill("0"), ...right];
  const words = parts.map((part) => /^[0-9a-f]{1,4}$/u.test(part) ? Number.parseInt(part, 16) : Number.NaN);
  return words.length === 8 && words.every(Number.isFinite) ? words : undefined;
}

/** True only for a globally routable address (loopback, private, link-local, multicast, transition and documentation ranges are rejected). */
export function isPublicFeedAddress(address: string): boolean {
  const value = address.trim().replace(/^\[|\]$/gu, "").toLowerCase();
  const family = isIP(value);
  if (family === 4) return ipv4Public(value.split(".").map(Number));
  if (family !== 6) return false;
  const words = ipv6Words(value);
  if (words === undefined) return false;
  const [first = 0, second = 0, third = 0, fourth = 0, fifth = 0, sixth = 0, seventh = 0, eighth = 0] = words;
  if (first === 0 && second === 0 && third === 0 && fourth === 0 && fifth === 0) {
    if (sixth === 0 && seventh === 0 && (eighth === 0 || eighth === 1)) return false;
    if (sixth === 0xffff) return ipv4Public([seventh >> 8, seventh & 0xff, eighth >> 8, eighth & 0xff]);
    return false;
  }
  if ((first & 0xfe00) === 0xfc00) return false;
  if ((first & 0xffc0) === 0xfe80) return false;
  if ((first & 0xff00) === 0xff00) return false;
  if (first === 0x2002) return false;
  if (first === 0x2001) {
    if (second <= 0x0003 || second === 0x0db8 || (second >= 0x0010 && second <= 0x002f)) return false;
  }
  if (first === 0x3fff && second < 0x1000) return false;
  if (first === 0x5f00) return false;
  return (first & 0xe000) === 0x2000;
}


async function resolvePublicAddresses(hostname: string) {
  const host = hostname.replace(/^\[|\]$/gu, "");
  if (isIP(host) !== 0) {
    if (!isPublicFeedAddress(host)) throw new DomainError("VALIDATION", "Feed host is not a public address");
    return [{ address: host, family: isIP(host) }];
  }
  let addresses: readonly { address: string; family: number }[];
  try { addresses = await dnsLookup(host, { all: true, verbatim: true }); }
  catch (error) { throw new DomainError("EXTERNAL", "Feed host could not be resolved", { cause: error }); }
  if (addresses.length === 0 || addresses.some(({ address }) => !isPublicFeedAddress(address))) throw new DomainError("VALIDATION", "Feed host resolves to a non-public address");
  return addresses;
}

/** The actual socket connects to these already-validated addresses; DNS cannot be re-resolved by the request library. */
export function pinnedFeedLookup(addresses: readonly { readonly address: string; readonly family: number }[]): LookupFunction {
  const primary = addresses.find(({ family }) => family === 4) ?? addresses[0];
  if (primary === undefined) throw new DomainError("EXTERNAL", "Feed host has no address");
  return ((hostname: string, options: unknown, callback: (...args: unknown[]) => void) => {
    if (typeof options === "object" && options !== null && "all" in options && (options as { all?: unknown }).all === true) callback(null, addresses.map(({ address, family }) => ({ address, family })));
    else callback(null, primary.address, primary.family);
  }) as unknown as LookupFunction;
}

/** Default transport pins the DNS-resolved public address and reads at most maxBytes from the response stream. */
export async function fetchFeedTransport(url: URL, signal: AbortSignal, maxBytes: number): Promise<FeedTransportResponse> {
  const addresses = await resolvePublicAddresses(url.hostname);
  const lookupFunction = pinnedFeedLookup(addresses);
  return await new Promise<FeedTransportResponse>((resolve, reject) => {
    let settled = false;
    const fail = (error: unknown) => { if (settled) return; settled = true; const reason = signal.aborted ? new DomainError(signal.reason instanceof Error && signal.reason.name === "TimeoutError" ? "TIMEOUT" : "ABORTED", "Feed request was aborted", { cause: error }) : error instanceof DomainError ? error : new DomainError("EXTERNAL", "Feed request failed", { cause: error }); reject(reason); };
    const response = httpsRequest(url, {
      method: "GET",
      signal,
      lookup: lookupFunction,
      headers: { accept: "application/rss+xml, application/atom+xml, application/xml, text/xml", "user-agent": "social-agent-v2/0.1" }
    }, (incoming) => {
      const status = incoming.statusCode ?? 0;
      const location = typeof incoming.headers.location === "string" ? incoming.headers.location : undefined;
      const contentType = typeof incoming.headers["content-type"] === "string" ? incoming.headers["content-type"] : undefined;
      if (status >= 300 && status < 400) { incoming.resume(); if (!settled) { settled = true; resolve({ status, ...(location === undefined ? {} : { location }), ...(contentType === undefined ? {} : { contentType }), body: "" }); } return; }
      const chunks: Buffer[] = []; let bytes = 0;
      incoming.on("data", (chunk: Buffer) => { bytes += chunk.length; if (bytes > maxBytes) { incoming.destroy(); fail(new DomainError("LIMIT_EXCEEDED", "Feed response exceeds its byte limit")); return; } chunks.push(Buffer.from(chunk)); });
      incoming.on("error", fail);
      incoming.on("end", () => { if (settled) return; settled = true; resolve({ status, ...(contentType === undefined ? {} : { contentType }), body: Buffer.concat(chunks).toString("utf8") }); });
    });
    response.on("timeout", () => { response.destroy(new DomainError("TIMEOUT", "Feed request timed out")); });
    response.on("error", fail);
    response.end();
  });
}

function normalizeFeedUrl(value: string): URL {
  try { return validateRssFeedUrl(value); }
  catch (error) { throw new DomainError("VALIDATION", error instanceof Error ? error.message : "Invalid RSS feed URL", { cause: error }); }
}

async function loadFeed(source: URL, transport: FeedTransport, signal: AbortSignal, maxBytes: number): Promise<{ readonly body: string; readonly finalUrl: URL; readonly title?: string }> {
  let current = source;
  const allowedOrigin = source.origin;
  for (let redirect = 0; redirect <= 3; redirect += 1) {
    let response: FeedTransportResponse;
    try { response = await transport(current, signal, maxBytes); }
    catch (error) { if (error instanceof DomainError) throw error; throw new DomainError(signal.aborted && signal.reason instanceof Error && signal.reason.name === "TimeoutError" ? "TIMEOUT" : "EXTERNAL", "Feed request failed", { cause: error }); }
    if ([301, 302, 303, 307, 308].includes(response.status)) {
      if (redirect === 3 || response.location === undefined || response.location.trim() === "") throw new DomainError("EXTERNAL", "Feed redirect limit reached");
      let next: URL;
      try { next = new URL(response.location, current); } catch { throw new DomainError("VALIDATION", "Feed redirect URL is invalid"); }
      if (next.protocol !== "https:" || next.origin !== allowedOrigin || next.username !== "" || next.password !== "") throw new DomainError("VALIDATION", "Feed redirect is outside the configured HTTPS origin");
      try { validateRssFeedUrl(next.href); } catch { throw new DomainError("VALIDATION", "Feed redirect URL failed the configured feed URL policy"); }
      current = next;
      continue;
    }
    if (response.status < 200 || response.status >= 300) throw new DomainError("EXTERNAL", `Feed returned HTTP ${String(response.status)}`);
    if (Buffer.byteLength(response.body, "utf8") > maxBytes) throw new DomainError("LIMIT_EXCEEDED", "Feed response exceeds its byte limit");
    return { body: response.body, finalUrl: current };
  }
  throw new DomainError("EXTERNAL", "Feed redirect was not resolved");
}

function toolDescriptionForFeedRead(): string {
  return `${TOOL_DESCRIPTION} \`url\`はfeed_listが返した設定済みURLだけを渡す。limitは返す最大件数。`;
}

const FeedReadInput = z.object({
  url: z.string().min(1).describe("feed_listが返した設定済みRSS/Atom URL。任意のURLは指定できない"),
  limit: z.number().int().min(1).max(20).default(10).describe("返す最大項目数（1〜20、既定10）")
});

/** Create the generic feed list/read tools. Hacker News and Hatena Bookmark are just configured URLs, not special implementations. */
export function createFeedTools(options: FeedToolOptions): readonly RegisteredTool[] {
  const feeds = options.feedUrls.map(normalizeFeedUrl);
  const allowed = new Map(feeds.map((url) => [url.href, url]));
  const logger = options.logger ?? noopLogger;
  const now = options.now ?? (() => new Date());
  const timeoutMs = options.timeoutMs ?? 10_000;
  const maxModelResultCharacters = options.maxModelResultCharacters ?? 2_000;
  const resultBudget = options.resultBudget ?? new ModelResultBudget(6_000);
  const transport = options.transport ?? fetchFeedTransport;
  const titles = new Map<string, string>();
  const modelView = (value: unknown): unknown => modelFromBoundedToolResult(value);
  const toolResult = (raw: unknown, runId: string) => boundToolResult(raw, runId, maxModelResultCharacters, resultBudget);
  const list: RegisteredTool = {
    name: "feed_list",
    description: "設定済みのRSS/Atom購読先一覧を返す。方向性が決まっているConcernの探索、idle Eventでのテーマが定まったニュース調査、会話の話題作りで、どの購読先を見るか選ぶために使う。方向性のない自由探索や一般検索、記事本文の取得には使わない。検索はweb_list、本文の取得・保存はweb_pageを使う。",
    schema: z.object({}).strict(),
    resultPolicy: { kind: "standard", modelView: (value: unknown) => modelView(value) },
    experienceEvidence: false,
    execute: (_input, context) => resultBudget.exclusive(context.runId, () => {
      assertModelResultCapacity(resultBudget, context.runId, maxModelResultCharacters, JSON.stringify([...allowed.entries()]).length * 2 + 4096);
      const sources = [...allowed.entries()].map(([url]) => ({ url, ...(titles.has(url) ? { title: titles.get(url) } : {}) }));
      return { ok: true, value: toolResult({ sources }, context.runId) };
    })
  };
  const read: RegisteredTool<z.infer<typeof FeedReadInput>> = {
    name: "feed_read",
    description: toolDescriptionForFeedRead(),
    schema: FeedReadInput,
    resultPolicy: { kind: "standard", modelView: (value: unknown) => modelView(value) },
    experienceEvidence: true,
    execute: (input, context, signal) => {
      const source = allowed.get(normalizeFeedUrl(input.url).href);
      if (source === undefined) throw new DomainError("VALIDATION", "RSS feed URL is not configured; use feed_list and pass a configured URL");
      return resultBudget.exclusive(context.runId, async () => {
        assertModelResultCapacity(resultBudget, context.runId, maxModelResultCharacters, options.maxResponseBytes * 2 + 4096);
        const combined = AbortSignal.any([signal, AbortSignal.timeout(timeoutMs)]);
        try {
          const loaded = await loadFeed(source, transport, combined, options.maxResponseBytes);
          const parsed = parseFeedDocument(loaded.body, loaded.finalUrl.href, input.limit);
          if (parsed.title !== undefined) titles.set(source.href, parsed.title);
          const raw = { feed: { url: source.href, ...(loaded.finalUrl.href === source.href ? {} : { resolvedUrl: loaded.finalUrl.href }), ...(parsed.title === undefined ? {} : { title: parsed.title }) }, fetchedAt: now().toISOString(), items: parsed.items };
          return { ok: true, value: toolResult(raw, context.runId) };
        } catch (error) {
          if (error instanceof DomainError) {
            if (error.code !== "VALIDATION") logger.log("warn", "feed.read_failed", { feedUrl: source.href, errorCode: error.code });
            throw error;
          }
          throw new DomainError("EXTERNAL", "Feed read failed", { cause: error });
        }
      });
    }
  };
  return [list, read];
}

