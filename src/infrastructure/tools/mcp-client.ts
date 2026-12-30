import { z } from "zod";

import type { McpServerConfig } from "../../config/mcp-servers.js";
import { DomainError } from "../../domain/contracts.js";

export const MCP_PROTOCOL_VERSION = "2025-11-25";
export type McpFetch = (input: string | URL | Request, init?: RequestInit) => Promise<Response>;

export type McpToolDescription = {
  readonly name: string;
  readonly description: string;
  readonly inputSchema: Record<string, unknown>;
};
export type McpCallResult = { readonly text: string; readonly structuredContent?: unknown };
export type McpToolListLimits = {
  readonly maxPages: number;
  readonly maxResponseBytes: number;
  readonly maxTotalBytes: number;
  readonly maxTools: number;
  readonly timeoutMs: number;
};

type SseMessageHandler = (messages: readonly unknown[]) => Promise<void>;

function parseSseDataBlock(block: string): unknown[] {
  const data = block.split(/\r?\n/u).filter((line) => line.startsWith("data:")).map((line) => line.slice(5).trimStart()).join("\n");
  if (data.trim() === "") return [];
  try {
    const parsed: unknown = JSON.parse(data);
    if (!Array.isArray(parsed)) return [parsed];
    const messages: unknown[] = [];
    for (const item of parsed) messages.push(item as unknown);
    return messages;
  } catch (error) { throw new DomainError("VALIDATION", "MCP returned invalid SSE JSON", { cause: error }); }
}

async function readBoundedResponseBody(response: Response, maxBytes: number, onSseMessages?: SseMessageHandler): Promise<{ readonly text: string; readonly bytes: number }> {
  const body = response.body;
  if (body === null) return { text: "", bytes: 0 };
  const contentType = response.headers.get("content-type") ?? "";
  const streamMessages = contentType.toLowerCase().includes("text/event-stream") && onSseMessages !== undefined;
  const reader = body.getReader();
  const chunks: Uint8Array[] = [];
  let bytes = 0;
  let pendingSse = "";
  const decoder = streamMessages ? new TextDecoder() : undefined;
  try {
    let next = await reader.read();
    while (!next.done) {
      bytes += next.value.byteLength;
      if (bytes > maxBytes) {
        await reader.cancel().catch(() => undefined);
        throw new DomainError("LIMIT_EXCEEDED", "MCP response exceeds its byte limit");
      }
      chunks.push(next.value);
      if (decoder !== undefined && onSseMessages !== undefined) {
        pendingSse += decoder.decode(next.value, { stream: true });
        for (;;) {
          const separator = /\r?\n\r?\n/u.exec(pendingSse);
          if (separator === null) break;
          const block = pendingSse.slice(0, separator.index);
          pendingSse = pendingSse.slice(separator.index + separator[0].length);
          const messages = parseSseDataBlock(block);
          if (messages.length > 0) await onSseMessages(messages);
        }
      }
      next = await reader.read();
    }
  } finally { reader.releaseLock(); }
  if (decoder !== undefined && onSseMessages !== undefined) {
    pendingSse += decoder.decode();
    if (pendingSse.trim() !== "") {
      const messages = parseSseDataBlock(pendingSse);
      if (messages.length > 0) await onSseMessages(messages);
    }
  }
  const combined = new Uint8Array(bytes);
  let offset = 0;
  for (const chunk of chunks) { combined.set(chunk, offset); offset += chunk.byteLength; }
  return { text: new TextDecoder().decode(combined), bytes };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function jsonRpcMessagesFromText(text: string, contentType: string): unknown[] {
  const candidates: unknown[] = [];
  if (contentType.toLowerCase().includes("text/event-stream")) {
    for (const block of text.split(/\r?\n\r?\n/u)) {
      const data = block.split(/\r?\n/u).filter((line) => line.startsWith("data:")).map((line) => line.slice(5).trimStart()).join("\n");
      if (data.trim() === "") continue;
      try {
        const parsed: unknown = JSON.parse(data);
        if (Array.isArray(parsed)) { for (const item of parsed) candidates.push(item as unknown); } else candidates.push(parsed);
      } catch (error) { throw new DomainError("VALIDATION", "MCP returned invalid SSE JSON", { cause: error }); }
    }
  } else {
    try {
      const parsed: unknown = JSON.parse(text);
      if (Array.isArray(parsed)) { for (const item of parsed) candidates.push(item as unknown); } else candidates.push(parsed);
    } catch (error) { throw new DomainError("VALIDATION", "MCP returned invalid JSON", { cause: error }); }
  }
  return candidates;
}

/**
 * One server's Streamable HTTP MCP connection. It deliberately exposes only the
 * read-only Tool surface used by DD-05 and is not a general MCP client SDK.
 */
export class McpClient {
  readonly #server: McpServerConfig;
  readonly #fetcher: McpFetch;
  #sessionId: string | undefined;
  #protocolVersion = MCP_PROTOCOL_VERSION;
  #nextId = 1;

  constructor(server: McpServerConfig, fetcher: McpFetch = fetch) {
    this.#server = server;
    this.#fetcher = fetcher;
  }

  #safeMessage(message: string): string {
    const token = this.#server.authorizationToken;
    const withoutToken = token === undefined || token === "" ? message : message.replaceAll(token, "[REDACTED]");
    return withoutToken.replace(/\bBearer\s+[^\s,;]+/giu, "Bearer [REDACTED]").slice(0, 500);
  }

  async #post(message: Record<string, unknown>, signal: AbortSignal, timeoutMs: number, maxBytes: number, onSseMessages?: SseMessageHandler): Promise<{ readonly text: string; readonly bytes: number; readonly status: number; readonly contentType: string }> {
    const requestSignal = AbortSignal.any([signal, AbortSignal.timeout(timeoutMs)]);
    let response: Response;
    try {
      response = await this.#fetcher(this.#server.url, {
        method: "POST",
        redirect: "manual",
        headers: {
          "content-type": "application/json",
          accept: "application/json, text/event-stream",
          "mcp-protocol-version": this.#protocolVersion,
          ...(this.#server.authorizationToken === undefined ? {} : { authorization: `Bearer ${this.#server.authorizationToken}` }),
          ...(this.#sessionId === undefined ? {} : { "mcp-session-id": this.#sessionId })
        },
        body: JSON.stringify(message),
        signal: requestSignal
      });
    } catch (error) {
      if (signal.aborted) throw new DomainError(signal.reason instanceof Error && signal.reason.name === "TimeoutError" ? "TIMEOUT" : "ABORTED", "MCP request was aborted", { cause: error });
      if (requestSignal.aborted) throw new DomainError("TIMEOUT", "MCP request timed out", { cause: error });
      throw new DomainError("EXTERNAL", "MCP request failed", { cause: error });
    }
    const session = response.headers.get("mcp-session-id");
    if (session !== null && session !== "") this.#sessionId = session;
    if (response.status >= 300 && response.status < 400) {
      await response.body?.cancel().catch(() => undefined);
      throw new DomainError("EXTERNAL", "MCP redirect is not allowed");
    }
    if (!response.ok) {
      await response.body?.cancel().catch(() => undefined);
      throw new DomainError("EXTERNAL", `MCP server returned HTTP ${String(response.status)}`);
    }
    try {
      return { ...(await readBoundedResponseBody(response, maxBytes, onSseMessages)), status: response.status, contentType: response.headers.get("content-type") ?? "" };
    } catch (error) {
      if (error instanceof DomainError) throw error;
      if (signal.aborted) throw new DomainError(signal.reason instanceof Error && signal.reason.name === "TimeoutError" ? "TIMEOUT" : "ABORTED", "MCP response was aborted", { cause: error });
      if (requestSignal.aborted) throw new DomainError("TIMEOUT", "MCP response timed out", { cause: error });
      throw error;
    }
  }

  async #rpc(method: string, params: Record<string, unknown>, signal: AbortSignal, timeoutMs: number, maxBytes: number): Promise<{ readonly result: unknown; readonly bytes: number }> {
    const id = this.#nextId;
    this.#nextId += 1;
    const deadline = Date.now() + timeoutMs;
    const handled = new Set<unknown>();
    const answerServerRequest = async (request: Record<string, unknown>): Promise<void> => {
      if (handled.has(request.id)) return;
      handled.add(request.id);
      const remaining = Math.max(1, deadline - Date.now());
      await this.#post({ jsonrpc: "2.0", id: request.id, error: { code: -32601, message: "Method not found" } }, signal, remaining, maxBytes);
    };
    const answerMessages = async (messages: readonly unknown[]): Promise<void> => {
      for (const candidate of messages) {
        if (isRecord(candidate) && typeof candidate.method === "string" && candidate.id !== undefined) await answerServerRequest(candidate);
      }
    };
    const response = await this.#post({ jsonrpc: "2.0", id, method, params }, signal, timeoutMs, maxBytes, answerMessages);
    if (response.status === 202 || response.status === 204 || response.text.trim() === "") throw new DomainError("VALIDATION", `MCP ${method} returned no response`);
    try {
      const messages = jsonRpcMessagesFromText(response.text, response.contentType);
      await answerMessages(messages);
      const matching = messages.find((candidate) => isRecord(candidate) && candidate.id === id && !("method" in candidate));
      if (!isRecord(matching)) throw new DomainError("VALIDATION", "MCP response did not contain the JSON-RPC response");
      if (isRecord(matching.error)) {
        const message = typeof matching.error.message === "string" ? matching.error.message : "MCP request failed";
        throw new DomainError("EXTERNAL", message.slice(0, 500));
      }
      if (!("result" in matching)) throw new DomainError("VALIDATION", "MCP response did not contain a result");
      return { result: matching.result, bytes: response.bytes };
    }
    catch (error) { if (error instanceof DomainError && error.code === "EXTERNAL") throw new DomainError("EXTERNAL", this.#safeMessage(error.message)); throw error; }
  }

  async initialize(signal: AbortSignal, timeoutMs: number, maxBytes: number): Promise<{ readonly toolsSupported: boolean }> {
    const response = await this.#rpc("initialize", { protocolVersion: MCP_PROTOCOL_VERSION, capabilities: {}, clientInfo: { name: "social-agent-v2", version: "0.1.0" } }, signal, timeoutMs, maxBytes);
    const parsed = z.object({ protocolVersion: z.string().min(1), capabilities: z.record(z.string(), z.unknown()), serverInfo: z.unknown().optional(), instructions: z.string().optional() }).loose().safeParse(response.result);
    if (!parsed.success) throw new DomainError("VALIDATION", "MCP initialize result is invalid", { cause: parsed.error });
    this.#protocolVersion = parsed.data.protocolVersion;
    const initialized = await this.#post({ jsonrpc: "2.0", method: "notifications/initialized" }, signal, timeoutMs, maxBytes);
    if (initialized.text.trim() !== "") throw new DomainError("VALIDATION", "MCP notifications/initialized returned an unexpected body");
    return { toolsSupported: Object.hasOwn(parsed.data.capabilities, "tools") };
  }

  async listTools(signal: AbortSignal, limits: McpToolListLimits): Promise<readonly McpToolDescription[]> {
    const tools: McpToolDescription[] = [];
    const cursors = new Set<string>();
    let totalBytes = 0;
    let seenTools = 0;
    for (let page = 1; ; page += 1) {
      if (page > limits.maxPages) throw new DomainError("LIMIT_EXCEEDED", "MCP tools/list page limit reached");
      const cursor = cursors.size === 0 ? undefined : [...cursors].at(-1);
      const response = await this.#rpc("tools/list", cursor === undefined ? {} : { cursor }, signal, limits.timeoutMs, limits.maxResponseBytes);
      totalBytes += response.bytes;
      if (totalBytes > limits.maxTotalBytes) throw new DomainError("LIMIT_EXCEEDED", "MCP tools/list total byte limit reached");
      const parsed = z.object({ tools: z.array(z.unknown()), nextCursor: z.string().optional() }).loose().safeParse(response.result);
      if (!parsed.success) throw new DomainError("VALIDATION", "MCP tools/list result is invalid", { cause: parsed.error });
      seenTools += parsed.data.tools.length;
      if (seenTools > limits.maxTools) throw new DomainError("LIMIT_EXCEEDED", "MCP tools/list Tool limit reached");
      for (const candidate of parsed.data.tools) {
        const tool = z.object({ name: z.string().min(1).max(128), description: z.string().min(1), inputSchema: z.record(z.string(), z.unknown()) }).loose().safeParse(candidate);
        if (!tool.success) throw new DomainError("VALIDATION", "MCP tools/list contained an invalid tool descriptor", { cause: tool.error });
        tools.push({ name: tool.data.name, description: tool.data.description, inputSchema: tool.data.inputSchema });
      }
      const next = parsed.data.nextCursor;
      if (next === undefined || next === "") return tools;
      if (cursors.has(next)) throw new DomainError("VALIDATION", "MCP tools/list returned a repeated cursor");
      cursors.add(next);
    }
  }

  async callTool(remoteName: string, args: Record<string, unknown>, signal: AbortSignal, timeoutMs: number, maxBytes: number): Promise<McpCallResult> {
    const response = await this.#rpc("tools/call", { name: remoteName, arguments: args }, signal, timeoutMs, maxBytes);
    const unpack = (value: unknown): McpCallResult => {
      if (!isRecord(value)) throw new DomainError("VALIDATION", "MCP tools/call result is invalid");
      if (value.isError === true) throw new DomainError("EXTERNAL", "MCP tool reported an error");
      if (!Array.isArray(value.content)) throw new DomainError("VALIDATION", "MCP tools/call result content must be an array");
      const content = value.content;
      const text = content.flatMap((item) => {
        if (!isRecord(item) || typeof item.type !== "string") throw new DomainError("VALIDATION", "MCP tools/call content item is invalid");
        if (item.type !== "text") return [];
        if (typeof item.text !== "string") throw new DomainError("VALIDATION", "MCP tools/call text content is invalid");
        return [item.text];
      }).join("\n");
      return { text, ...(value.structuredContent === undefined ? {} : { structuredContent: value.structuredContent }) };
    };
    return unpack(response.result);
  }
}
