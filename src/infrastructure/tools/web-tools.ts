import { z } from "zod";

import type { RegisteredTool } from "../../application/tool-registry.js";
import { DomainError } from "../../domain/contracts.js";
import type { WebArchive } from "../../application/web-archive.js";

const HttpUrl = z.url().refine((value) => ["http:", "https:"].includes(new URL(value).protocol));
const SearchResult = z.object({ rank: z.number().int().positive(), title: z.string(), url: HttpUrl, snippet: z.string().nullable().optional(), published_date: z.string().nullable().optional() });
const ListResponse = z.object({ query: z.string(), k: z.number().int(), results: z.array(SearchResult) });
const PageResponse = z.object({ docs: z.array(z.object({ url: HttpUrl, title: z.string(), markdown: z.string() })) });
export type WebOptions = { readonly timeoutMs?: number; readonly maxBytes?: number; readonly fetcher?: typeof fetch; readonly archive?: WebArchive };
export const WEB_ARCHIVE_RESULT_MAX_CHARACTERS = 2_000;

function records(value: unknown): Record<string, unknown>[] {
  return Array.isArray(value) ? value.filter((item): item is Record<string, unknown> => typeof item === "object" && item !== null) : [];
}
function record(value: unknown): Record<string, unknown> { return typeof value === "object" && value !== null ? value as Record<string, unknown> : {}; }
const projectSearch = (value: unknown): unknown => {
  const result = record(value); const results = records(result.results);
  return { ...(result.query === undefined ? {} : { query: result.query }), resultCount: results.length, results: results.slice(0, 5).map(({ snapshotId, title, url }) => ({ ...(snapshotId === undefined ? {} : { snapshotId }), title, url })) };
};
const projectPages = (value: unknown): unknown => ({ documents: records(record(value).documents).map(({ snapshotId, url, title, summary, status }) => ({ snapshotId, url, title, summary, ...(status === undefined || status === "ready" ? {} : { status }) })) });
const webResultView = (value: unknown): string => {
  const root = record(value); const entries = records(root.documents ?? root.results);
  if (entries.length === 0) return "Web検索・取得で利用できる結果はなかった";
  return entries.map((entry) => {
    const title = typeof entry.title === "string" ? entry.title : "題名なし";
    const url = typeof entry.url === "string" ? entry.url : undefined;
    const summary = typeof entry.summary === "string" ? entry.summary : typeof entry.snippet === "string" ? entry.snippet : undefined;
    const reference = typeof entry.snapshotId === "string" ? `\n  参照: ${entry.snapshotId}` : "";
    return `- ${title}${url === undefined ? "" : `\n  URL: ${url}`}${summary === undefined ? "" : `\n  要点: ${summary}`}${reference}`;
  }).join("\n");
};


async function request<T>(baseUrl: string, path: "/list" | "/page", body: unknown, schema: z.ZodType<T>, signal: AbortSignal, options: WebOptions): Promise<T> {
  const combined = AbortSignal.any([signal, AbortSignal.timeout(options.timeoutMs ?? 10_000)]);
  let response: Response;
  try { response = await (options.fetcher ?? fetch)(new URL(path, baseUrl), { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body), signal: combined }); }
  catch (error) { throw new DomainError(combined.aborted ? "TIMEOUT" : "EXTERNAL", "Web tool request failed", { cause: error }); }
  if (!response.ok) throw new DomainError("EXTERNAL", `Web tool returned HTTP ${String(response.status)}`);
  const text = await response.text();
  if (Buffer.byteLength(text) > (options.maxBytes ?? 1_000_000)) throw new DomainError("VALIDATION", "Web tool response is too large");
  let json: unknown; try { json = JSON.parse(text); } catch (error) { throw new DomainError("VALIDATION", "Web tool returned invalid JSON", { cause: error }); }
  const parsed = schema.safeParse(json); if (!parsed.success) throw new DomainError("VALIDATION", "Web tool response does not match its contract", { cause: parsed.error });
  return parsed.data;
}

export async function fetchWebPages(baseUrl: string, url: string, signal: AbortSignal, options: WebOptions = {}) {
  return request(baseUrl, "/page", { urls: HttpUrl.parse(url) }, PageResponse, signal, options);
}

const ArchiveSearchInput = z.object({ query: z.string().min(1).describe("保存済みページの検索語"), limit: z.number().int().min(1).max(20).default(5).describe("返す最大件数"), fetchedAfter: z.iso.datetime({ offset: true }).optional().describe("このISO 8601日時以降に取得したページへ限定する"), urlPrefix: HttpUrl.optional().describe("このURL prefixに一致するページへ限定する") });

const ArchiveReadInput = z.object({ snapshotId: z.string().min(1).describe("web_pageまたは検索結果が返したsnapshot ID"), offset: z.number().int().nonnegative().default(0).describe("本文を読み始める0始まり文字位置"), maxCharacters: z.number().int().min(1).max(WEB_ARCHIVE_RESULT_MAX_CHARACTERS).default(WEB_ARCHIVE_RESULT_MAX_CHARACTERS).describe("返す最大文字数") });

const ArchiveGrepInput = z.object({ snapshotId: ArchiveReadInput.shape.snapshotId, pattern: z.string().min(1).max(200).describe("保存済み本文から検索する文字列"), contextLines: z.number().int().min(0).max(5).default(2).describe("一致箇所の前後に含める行数"), maxMatches: z.number().int().min(1).max(20).default(10).describe("返す最大一致件数"), maxCharacters: ArchiveReadInput.shape.maxCharacters });

export function createWebTools(baseUrl: string, options: WebOptions = {}): readonly RegisteredTool[] {
  const serviceUrl = new URL(baseUrl); if (!["http:", "https:"].includes(serviceUrl.protocol)) throw new Error("Web service base URL must use HTTP(S)");
  const tools: RegisteredTool[] = [
    { name: "web_list", description: "Webを検索し、関連するURLの一覧を返す。", schema: z.object({ q: z.string().min(1).describe("Web検索クエリ"), k: z.number().int().min(1).max(20).describe("返す検索結果数") }), resultPolicy: { kind: "standard", project: projectSearch, modelView: webResultView }, experienceEvidence: true, execute: async (input, _context, signal) => ({ ok: true, value: await request(baseUrl, "/list", input, ListResponse, signal, options) }) },
    { name: "web_page", description: "Webページを取得・保存し、要約とsnapshot IDを返す。本文は返さない。", schema: z.object({ urls: HttpUrl.describe("取得するHTTP(S) URL") }), resultPolicy: { kind: "standard", project: projectPages, modelView: webResultView }, experienceEvidence: true, execute: async (input: { readonly urls: string }, context, signal) => { const page = await fetchWebPages(baseUrl, input.urls, signal, options); if (options.archive === undefined) throw new DomainError("EXTERNAL", "Web archive is required for web_page"); const archived = await options.archive.archivePages(page.docs, { agentId: context.agentId, runId: context.runId, eventId: context.eventId ?? context.runId, toolCallId: context.toolCallId ?? context.idempotencyKey }, signal); const documents = archived.map(({ snapshotId, url, title, summary, status }) => ({ snapshotId, url, title, summary, ...(status === "ready" ? {} : { status }) })); return { ok: true, value: { documents } }; } }
  ];
  if (options.archive !== undefined) tools.push(
    { name: "web_archive_search", description: "Search web pages in the shared archive", schema: ArchiveSearchInput, resultPolicy: { kind: "standard", project: projectSearch, modelView: webResultView }, experienceEvidence: true, execute: async (input: z.infer<typeof ArchiveSearchInput>, _context, signal) => { return { ok: true, value: { results: await options.archive?.search(input, signal) ?? [] } }; } },
    { name: "web_archive_read", description: "Read at most 2000 characters from a shared archived page. Prefer web_archive_grep, then use offset for another small range only when needed.", schema: ArchiveReadInput, resultPolicy: { kind: "content-read", defaultRequestCharacters: 2_000, runCharacterBudget: 6_000 }, experienceEvidence: true, execute: async (input: z.infer<typeof ArchiveReadInput>) => { return { ok: true, value: await options.archive?.read(input.snapshotId, input.offset, input.maxCharacters) }; } },
    { name: "web_archive_grep", description: "Find relevant lines before reading raw page ranges; returns at most 2000 text characters.", schema: ArchiveGrepInput, resultPolicy: { kind: "content-read", defaultRequestCharacters: 2_000, runCharacterBudget: 6_000 }, experienceEvidence: true, execute: async (input: z.infer<typeof ArchiveGrepInput>) => { return { ok: true, value: await options.archive?.grep(input.snapshotId, input.pattern, input.contextLines, input.maxMatches, input.maxCharacters) }; } }
  );
  return tools;
}
