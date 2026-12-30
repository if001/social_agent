import { readFile } from "node:fs/promises";

import { parse } from "yaml";
import { z } from "zod";

const McpServerId = z.string().regex(/^[a-z][a-z0-9]{0,15}$/u, "must be lowercase alphanumeric, start with a letter, and be at most 16 characters");
const HttpsEndpoint = z.url().refine((value) => {
  const url = new URL(value);
  return url.protocol === "https:" && url.username === "" && url.password === "";
}, "must be an HTTPS URL without userinfo");
const PositiveInteger = z.number().int().positive();
const NonNegativeInteger = z.number().int().nonnegative();
const AllowedToolSchema = z.object({
  name: z.string().min(1).max(128).regex(/^[A-Za-z0-9_.-]+$/u, "must be a valid MCP tool name"),
  approvedDescriptorSha256: z.string().regex(/^[0-9a-f]{64}$/u, "must be a lowercase SHA-256 hex digest"),
  resultPolicy: z.enum(["standard", "content-read"]),
  experienceEvidence: z.boolean(),
  defaultRequestCharacters: PositiveInteger.optional(),
  runCharacterBudget: PositiveInteger.optional()
}).strict().superRefine((value, context) => {
  if (value.resultPolicy === "content-read" && (value.defaultRequestCharacters === undefined || value.runCharacterBudget === undefined)) {
    context.addIssue({ code: "custom", message: "content-read requires defaultRequestCharacters and runCharacterBudget" });
  }
});
const McpServerSchema = z.object({
  id: McpServerId,
  enabled: z.boolean().default(true),
  transport: z.literal("streamable-http"),
  url: HttpsEndpoint,
  auth: z.object({ type: z.literal("bearer"), tokenEnvironmentVariable: z.string().regex(/^[A-Z][A-Z0-9_]*$/u, "must be an environment variable name") }).strict(),
  allowedTools: z.array(AllowedToolSchema).min(1).max(8),
  allowedContexts: z.array(z.literal("agent-core")).min(1),
  connectTimeoutMs: PositiveInteger.default(3_000),
  discoveryTimeoutMs: PositiveInteger.default(5_000),
  maxDiscoveryPages: PositiveInteger.default(20),
  maxDiscoveryResponseBytes: PositiveInteger.default(1_000_000),
  maxDiscoveryTotalBytes: PositiveInteger.default(2_000_000),
  maxDiscoveredTools: PositiveInteger.default(100),
  maxTools: PositiveInteger.default(8),
  maxDescriptorCharacters: PositiveInteger.default(8_000),
  maxModelResultCharacters: PositiveInteger.default(2_000),
  maxCallsPerRun: PositiveInteger.default(3),
  timeoutMs: PositiveInteger.default(20_000),
  maxResponseBytes: PositiveInteger.default(1_000_000)
}).strict().superRefine((value, context) => {
  if (value.allowedTools.length > value.maxTools) context.addIssue({ code: "custom", path: ["allowedTools"], message: "allowedTools exceeds maxTools" });
  if (new Set(value.allowedTools.map((tool) => tool.name)).size !== value.allowedTools.length) context.addIssue({ code: "custom", path: ["allowedTools"], message: "allowedTools must be unique" });
});
const McpServersFileSchema = z.object({
  version: z.literal(1),
  startupBudgetMs: PositiveInteger.default(10_000),
  maxRunModelResultCharacters: NonNegativeInteger.default(6_000),
  maxTotalTools: PositiveInteger.default(16),
  maxTotalDescriptorCharacters: NonNegativeInteger.default(16_000),
  servers: z.array(McpServerSchema).default([])
}).strict().superRefine((value, context) => {
  if (new Set(value.servers.map((server) => server.id)).size !== value.servers.length) context.addIssue({ code: "custom", path: ["servers"], message: "server ids must be unique" });
  if (value.servers.reduce((sum, server) => sum + server.allowedTools.length, 0) > value.maxTotalTools) context.addIssue({ code: "custom", path: ["servers"], message: "configured MCP tools exceed maxTotalTools" });
});

export type McpServerFileConfig = z.infer<typeof McpServerSchema>;
export type McpServerConfig = Omit<McpServerFileConfig, "auth"> & { readonly authorizationToken?: string };
export type McpSettings = {
  readonly startupBudgetMs: number;
  readonly maxRunModelResultCharacters: number;
  readonly maxTotalTools: number;
  readonly maxTotalDescriptorCharacters: number;
  readonly servers: readonly McpServerConfig[];
};

const EMPTY_SETTINGS = McpServersFileSchema.parse({ version: 1 });

export async function loadMcpServersFile(path: string, environment: Readonly<Record<string, string | undefined>>): Promise<McpSettings> {
  let parsed: z.infer<typeof McpServersFileSchema>;
  try { parsed = McpServersFileSchema.parse(parse(await readFile(path, "utf8"))); }
  catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") parsed = EMPTY_SETTINGS;
    else throw error;
  }
  return {
    startupBudgetMs: parsed.startupBudgetMs,
    maxRunModelResultCharacters: parsed.maxRunModelResultCharacters,
    maxTotalTools: parsed.maxTotalTools,
    maxTotalDescriptorCharacters: parsed.maxTotalDescriptorCharacters,
    servers: parsed.servers.map((server) => {
      const token = environment[server.auth.tokenEnvironmentVariable]?.trim();
      const rest = Object.fromEntries(Object.entries(server).filter(([key]) => key !== "auth")) as Omit<McpServerFileConfig, "auth">;
      return { ...rest, ...(token === undefined || token === "" ? {} : { authorizationToken: token }) };
    })
  };
}
