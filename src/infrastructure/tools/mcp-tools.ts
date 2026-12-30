import { createHash } from "node:crypto";
import { z } from "zod";

import type { McpServerConfig, McpSettings } from "../../config/mcp-servers.js";
import type { RegisteredTool } from "../../application/tool-registry.js";
import { DomainError } from "../../domain/contracts.js";
import { noopLogger, type Logger } from "../../observability/logger.js";
import { assertModelResultCapacity, boundToolResult, modelFromBoundedToolResult } from "./bounded-tool-result.js";
import { McpClient, type McpFetch, type McpToolDescription } from "./mcp-client.js";
import { ModelResultBudget } from "./model-result-budget.js";

type AllowedToolConfig = McpServerConfig["allowedTools"][number];

export type McpToolOptions = {
  readonly fetcher?: McpFetch;
  readonly logger?: Logger;
  readonly resultBudget?: ModelResultBudget;
  readonly existingToolNames?: ReadonlySet<string>;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** Canonical JSON with sorted object keys, NFC strings and no reliance on JavaScript's integer-key ordering. */
export function mcpCanonicalJson(value: unknown): string {
  if (typeof value === "string") return JSON.stringify(value.normalize("NFC"));
  if (typeof value === "number" || typeof value === "boolean" || value === null) return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map((item) => mcpCanonicalJson(item)).join(",")}]`;
  if (!isRecord(value)) return "null";
  const entries = new Map<string, unknown>();
  for (const [key, item] of Object.entries(value)) {
    const normalized = key.normalize("NFC");
    if (entries.has(normalized)) throw new Error("MCP descriptor has keys that collide after NFC normalization");
    entries.set(normalized, item);
  }
  return `{${[...entries.entries()].sort(([left], [right]) => left < right ? -1 : left > right ? 1 : 0).map(([key, item]) => `${JSON.stringify(key)}:${mcpCanonicalJson(item)}`).join(",")}}`;
}

/** A stable digest of the remote name, description and input schema approved by an operator. */
export function mcpDescriptorSha256(tool: { readonly name: string; readonly description: string; readonly inputSchema: Record<string, unknown> }): string {
  return createHash("sha256").update(mcpCanonicalJson({ name: tool.name, description: tool.description, inputSchema: tool.inputSchema }), "utf8").digest("hex");
}

/** Deterministic, model-facing alias. The readable prefix is bounded and the hash prevents concatenation collisions. */
export function mcpToolAlias(serverId: string, remoteName: string): string {
  const readable = remoteName.toLowerCase().replace(/[^a-z0-9_]+/gu, "_").replace(/^_+|_+$/gu, "").slice(0, 32) || "tool";
  const digest = createHash("sha256").update(`${serverId}\0${remoteName}`, "utf8").digest("hex").slice(0, 10);
  return `mcp_${serverId}_${readable}_${digest}`;
}

const SUPPORTED_SCHEMA_KEYS = new Set([
  "$schema", "title", "description", "type", "properties", "required", "additionalProperties", "enum", "const",
  "minimum", "maximum", "exclusiveMinimum", "exclusiveMaximum", "minLength", "maxLength", "pattern", "format", "minItems",
  "maxItems", "items", "default"
]);
const SUPPORTED_TYPES = new Set(["string", "number", "integer", "boolean", "array", "object"]);
const SUPPORTED_FORMATS = new Set(["date", "uri"]);

function assertSupportedSchemaNode(value: unknown, topLevel: boolean, depth: number, count: { value: number }): void {
  if (!isRecord(value)) throw new Error("MCP inputSchema must be an object");
  if (depth > 12 || count.value > 200) throw new Error("MCP inputSchema is too deep or too large");
  count.value += 1;
  for (const key of Object.keys(value)) {
    if (!SUPPORTED_SCHEMA_KEYS.has(key)) throw new Error(`MCP inputSchema uses an unsupported keyword: ${key}`);
    if (key === "$schema" && !topLevel) throw new Error("MCP inputSchema has $schema outside the root");
  }
  const type = value.type;
  if (typeof type !== "string" || !SUPPORTED_TYPES.has(type)) throw new Error("MCP inputSchema must use a supported single type");
  if (topLevel && type !== "object") throw new Error("MCP inputSchema root must be an object schema");
  if (value.title !== undefined && typeof value.title !== "string") throw new Error("MCP inputSchema title must be a string");
  if (value.description !== undefined && typeof value.description !== "string") throw new Error("MCP inputSchema description must be a string");
  if (value.format !== undefined) {
    if (type !== "string" || typeof value.format !== "string" || !SUPPORTED_FORMATS.has(value.format)) throw new Error("MCP inputSchema uses an unsupported format");
  }
  if (type === "object") {
    if (value.properties !== undefined) {
      if (!isRecord(value.properties)) throw new Error("MCP inputSchema properties must be an object");
      for (const property of Object.values(value.properties)) assertSupportedSchemaNode(property, false, depth + 1, count);
    }
    if (value.required !== undefined && (!Array.isArray(value.required) || value.required.some((item) => typeof item !== "string"))) throw new Error("MCP inputSchema required must be an array of strings");
    if (Array.isArray(value.required)) {
      const properties = isRecord(value.properties) ? value.properties : {};
      for (const name of value.required) if (typeof name === "string" && !Object.hasOwn(properties, name)) throw new Error("MCP inputSchema required names must exist in properties");
    }
    if (value.additionalProperties !== undefined && typeof value.additionalProperties !== "boolean") throw new Error("MCP inputSchema additionalProperties must be boolean");
  } else if (value.properties !== undefined || value.required !== undefined || value.additionalProperties !== undefined) {
    throw new Error("object-only JSON Schema keyword is used by a non-object schema");
  }
  if (type === "array") {
    if (value.items === undefined) throw new Error("MCP array schema requires items");
    assertSupportedSchemaNode(value.items, false, depth + 1, count);
  } else if (value.items !== undefined || value.minItems !== undefined || value.maxItems !== undefined) {
    throw new Error("array-only JSON Schema keyword is used by a non-array schema");
  }
}

/** Convert only the explicitly supported, lossless JSON Schema subset. Unsupported keywords fail closed. */
export function jsonSchemaToZod(schema: Record<string, unknown>): z.ZodType {
  assertSupportedSchemaNode(schema, true, 0, { value: 0 });
  try { return z.fromJSONSchema(schema); }
  catch (error) { throw new Error("MCP inputSchema could not be converted without loss", { cause: error }); }
}

function descriptorCharacters(tool: McpToolDescription): number {
  return tool.description.length + JSON.stringify(tool.inputSchema).length;
}

function redactText(text: string, token: string | undefined): string {
  if (token !== undefined && token !== "") text = text.replaceAll(token, "[REDACTED]");
  return text.replace(/\bBearer\s+[^\s,;]+/giu, "Bearer [REDACTED]");
}

function redactValue(value: unknown, token: string | undefined): unknown {
  if (typeof value === "string") return redactText(value, token);
  if (Array.isArray(value)) return value.map((item) => redactValue(item, token));
  if (!isRecord(value)) return value;
  return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, redactValue(item, token)]));
}

function safeError(error: unknown, token: string | undefined): string {
  const text = error instanceof Error ? error.message : "MCP operation failed";
  return redactText(text, token).slice(0, 300);
}

function roundedRemaining(deadline: number): number {
  return Math.max(0, deadline - Date.now());
}

async function discoverServer(server: McpServerConfig, settings: McpSettings, startDeadline: number, globalSignal: AbortSignal, options: McpToolOptions): Promise<{ readonly client: McpClient; readonly tools: readonly McpToolDescription[] } | undefined> {
  const logger = options.logger ?? noopLogger;
  if (server.authorizationToken === undefined) {
    logger.log("warn", "mcp.server_skipped", { serverId: server.id, reason: "missing_credential" });
    return undefined;
  }
  const client = new McpClient(server, options.fetcher ?? fetch);
  try {
    const connectTimeout = Math.min(server.connectTimeoutMs, roundedRemaining(startDeadline));
    if (connectTimeout <= 0) throw new DomainError("TIMEOUT", "MCP startup budget expired");
    const initialized = await client.initialize(globalSignal, connectTimeout, server.maxResponseBytes);
    if (!initialized.toolsSupported) {
      logger.log("warn", "mcp.server_skipped", { serverId: server.id, reason: "tools_capability_missing" });
      return undefined;
    }
    const tools = await client.listTools(globalSignal, {
      maxPages: server.maxDiscoveryPages,
      maxResponseBytes: server.maxDiscoveryResponseBytes,
      maxTotalBytes: server.maxDiscoveryTotalBytes,
      maxTools: server.maxDiscoveredTools,
      timeoutMs: Math.min(server.discoveryTimeoutMs, Math.max(1, roundedRemaining(startDeadline)))
    });
    return { client, tools };
  } catch (error) {
    logger.log("warn", "mcp.server_skipped", { serverId: server.id, reason: "discovery_failed", errorMessage: safeError(error, server.authorizationToken) });
    return undefined;
  }
}

type Candidate = {
  readonly server: McpServerConfig;
  readonly client: McpClient;
  readonly tool: McpToolDescription;
  readonly allowed: AllowedToolConfig;
  readonly schema: z.ZodType;
  readonly alias: string;
  readonly characters: number;
};

/** Discover configured MCP servers and return only descriptor-approved tools wrapped as normal RegisteredTools. */
export async function createMcpTools(settings: McpSettings, options: McpToolOptions = {}): Promise<readonly RegisteredTool[]> {
  const logger = options.logger ?? noopLogger;
  for (const problem of settings.problems ?? []) logger.log("warn", "mcp.config_skipped", { reason: problem });
  const active = settings.servers.filter((server) => server.enabled);
  if (active.length === 0) return [];
  const startedAt = Date.now();
  const globalSignal = AbortSignal.timeout(settings.startupBudgetMs);
  const startDeadline = startedAt + settings.startupBudgetMs;
  const discoveries = await Promise.all(active.map((server) => discoverServer(server, settings, startDeadline, globalSignal, options)));
  const discoveryByServer = new Map<string, { readonly client: McpClient; readonly tools: readonly McpToolDescription[] }>();
  for (const [index, server] of active.entries()) {
    const found = discoveries[index];
    if (found !== undefined) discoveryByServer.set(server.id, found);
  }

  const raw: Candidate[] = [];
  for (const server of settings.servers) {
    if (!server.enabled) continue;
    const discovery = discoveryByServer.get(server.id);
    if (discovery === undefined || !server.allowedContexts.includes("agent-core")) continue;
    const discoveredByName = new Map(discovery.tools.map((tool) => [tool.name, tool]));
    for (const allowed of server.allowedTools) {
      const tool = discoveredByName.get(allowed.name);
      if (tool === undefined) continue;
      let observedDescriptorSha256: string;
      try { observedDescriptorSha256 = mcpDescriptorSha256(tool); }
      catch (error) { logger.log("warn", "mcp.tool_skipped", { serverId: server.id, remoteToolName: tool.name, reason: "descriptor_canonicalization_failed", errorMessage: safeError(error, server.authorizationToken) }); continue; }
      if (observedDescriptorSha256 !== allowed.approvedDescriptorSha256) {
        logger.log("warn", "mcp.tool_skipped", { serverId: server.id, remoteToolName: tool.name, reason: "descriptor_hash_mismatch", observedDescriptorSha256 });
        continue;
      }
      let schema: z.ZodType;
      try { schema = jsonSchemaToZod(tool.inputSchema); }
      catch (error) { logger.log("warn", "mcp.tool_skipped", { serverId: server.id, remoteToolName: tool.name, reason: "invalid_input_schema", errorMessage: safeError(error, server.authorizationToken) }); continue; }
      const characters = descriptorCharacters(tool);
      if (characters > server.maxDescriptorCharacters) { logger.log("warn", "mcp.tool_skipped", { serverId: server.id, remoteToolName: tool.name, reason: "descriptor_too_large" }); continue; }
      raw.push({ server, client: discovery.client, tool, allowed, schema, alias: mcpToolAlias(server.id, tool.name), characters });
    }
  }

  const counts = new Map<string, number>();
  for (const candidate of raw) counts.set(candidate.alias, (counts.get(candidate.alias) ?? 0) + 1);
  const existing = options.existingToolNames ?? new Set<string>();
  const surviving = raw.filter((candidate) => {
    const collision = (counts.get(candidate.alias) ?? 0) > 1 || existing.has(candidate.alias);
    if (collision) logger.log("warn", "mcp.tool_skipped", { serverId: candidate.server.id, remoteToolName: candidate.tool.name, reason: "tool_name_collision" });
    return !collision;
  });

  const selected: Candidate[] = [];
  let totalCharacters = 0;
  for (const candidate of surviving) {
    if (selected.length >= settings.maxTotalTools || totalCharacters + candidate.characters > settings.maxTotalDescriptorCharacters) {
      logger.log("warn", "mcp.tool_skipped", { serverId: candidate.server.id, remoteToolName: candidate.tool.name, reason: "total_registration_limit" });
      continue;
    }
    selected.push(candidate); totalCharacters += candidate.characters;
  }

  const resultBudget = options.resultBudget ?? new ModelResultBudget(settings.maxRunModelResultCharacters);
  const serverCallCounts = new Map<string, Map<string, number>>();
  const view = (value: unknown): unknown => modelFromBoundedToolResult(value);

  return selected.map(({ server, client, tool, allowed, schema, alias }) => {
    const modelView = view;
    const resultCharacterLimit = allowed.resultPolicy === "content-read" ? Math.min(server.maxModelResultCharacters, allowed.defaultRequestCharacters ?? server.maxModelResultCharacters) : server.maxModelResultCharacters;
    const resultPolicy = allowed.resultPolicy === "content-read"
      ? { kind: "content-read" as const, defaultRequestCharacters: allowed.defaultRequestCharacters ?? server.maxModelResultCharacters, runCharacterBudget: allowed.runCharacterBudget ?? settings.maxRunModelResultCharacters, modelView }
      : { kind: "standard" as const, modelView };
    const registered: RegisteredTool = {
      name: alias,
      description: tool.description,
      schema,
      resultPolicy,
      experienceEvidence: allowed.experienceEvidence,
      execute: (input, context, signal) => resultBudget.exclusive(context.runId, async () => {
        assertModelResultCapacity(resultBudget, context.runId, resultCharacterLimit, server.maxResponseBytes * 2 + 4096);
        const runCounts = serverCallCounts.get(context.runId) ?? new Map<string, number>();
        const used = runCounts.get(server.id) ?? 0;
        if (used >= server.maxCallsPerRun) throw new DomainError("LIMIT_EXCEEDED", `MCP server ${server.id} call limit reached for this Run`);
        runCounts.set(server.id, used + 1); serverCallCounts.set(context.runId, runCounts);
        const timeout = Math.max(1, Math.min(server.timeoutMs, Math.max(1, context.transport?.expiresAt === undefined ? server.timeoutMs : Date.parse(context.transport.expiresAt) - Date.now())));
        const response = await client.callTool(tool.name, input as Record<string, unknown>, signal, timeout, server.maxResponseBytes);
        const token = server.authorizationToken;
        const cleaned = redactValue({ content: response.text, ...(response.structuredContent === undefined ? {} : { structuredContent: response.structuredContent }) }, token);
        return { ok: true, value: boundToolResult(cleaned, context.runId, resultCharacterLimit, resultBudget) };
      })
    };
    return registered;
  });
}
