import { z } from "zod";

const ReplacementSchema = z.enum(["replaceable", "fixed", "unknown"]);
const PersistenceSchema = z.enum(["durable", "session-only", "unknown"]);
const PortabilitySchema = z.enum(["portable", "fixed", "unknown"]);
const KnowledgeScopeSchema = z.enum(["agent-private", "exchange", "shared-archive", "unavailable"]);

export const StaticSubstrateProfileSchema = z.object({
  embodiment: z.literal("software-agent"),
  body: z.object({ form: z.literal("software-process"), replacement: ReplacementSchema }).strict(),
  model: z.object({ form: z.literal("llm"), replacement: ReplacementSchema }).strict(),
  memory: z.object({
    store: z.literal("postgres"),
    scope: z.literal("agent-private"),
    persistence: PersistenceSchema,
    portability: PortabilitySchema
  }).strict(),
  knowledge: z.object({
    memory: z.literal("agent-private"),
    conversation: z.literal("exchange"),
    web: KnowledgeScopeSchema
  }).strict(),
  tools: z.object({ replacement: ReplacementSchema }).strict()
}).strict();
export type StaticSubstrateProfile = z.infer<typeof StaticSubstrateProfileSchema>;

export const defaultStaticSubstrateProfile: StaticSubstrateProfile = {
  embodiment: "software-agent",
  body: { form: "software-process", replacement: "replaceable" },
  model: { form: "llm", replacement: "replaceable" },
  memory: { store: "postgres", scope: "agent-private", persistence: "durable", portability: "portable" },
  knowledge: { memory: "agent-private", conversation: "exchange", web: "shared-archive" },
  tools: { replacement: "replaceable" }
};

export const SubstrateCapabilitiesSchema = z.object({
  autonomy: z.object({ idle: z.object({ enabled: z.boolean(), intervalMs: z.number().int().positive() }).strict() }).strict(),
  scheduledTasks: z.object({ create: z.enum(["explicit-user-request-only", "unavailable"]), execute: z.boolean(), cancel: z.boolean(), update: z.boolean() }).strict(),
  conversation: z.object({ multiTurn: z.boolean(), asynchronous: z.boolean(), peerInitiation: z.enum(["allowlisted", "unavailable"]), peerResume: z.boolean() }).strict(),
  output: z.object({ text: z.boolean(), proactiveChannelPost: z.boolean() }).strict()
}).strict();
export type SubstrateCapabilities = z.infer<typeof SubstrateCapabilitiesSchema>;

export const defaultSubstrateCapabilities: SubstrateCapabilities = {
  autonomy: { idle: { enabled: true, intervalMs: 86_400_000 } },
  scheduledTasks: { create: "explicit-user-request-only", execute: true, cancel: true, update: true },
  conversation: { multiTurn: true, asynchronous: true, peerInitiation: "unavailable", peerResume: false },
  output: { text: true, proactiveChannelPost: false }
};

export const AgentSubstrateSchema = StaticSubstrateProfileSchema.extend({
  tools: z.object({ replacement: ReplacementSchema, available: z.array(z.string().trim().min(1).max(80)).max(20) }).strict(),
  capabilities: SubstrateCapabilitiesSchema
}).strict();
export type AgentSubstrate = z.infer<typeof AgentSubstrateSchema>;

export const SubstrateViewSchema = z.object({ description: z.string().trim().min(1).max(1_200) }).strict();
export type SubstrateView = z.infer<typeof SubstrateViewSchema>;

const CAPABILITY_GROUPS: readonly { readonly prefix: readonly string[]; readonly label: string }[] = [
  { prefix: ["memory", "retrieval", "self", "interaction", "relationship", "concern"], label: "memory" },
  { prefix: ["web"], label: "web" },
  { prefix: ["file"], label: "file" },
  { prefix: ["schedule"], label: "schedule" },
  { prefix: ["peer"], label: "peer-message" }
];

export function toolCapabilities(tools: readonly string[]): readonly string[] {
  const labels = tools.map((tool) => CAPABILITY_GROUPS.find(({ prefix }) => prefix.some((part) => tool.startsWith(part)))?.label).filter((label): label is string => label !== undefined);
  return [...new Set(labels)];
}

export function substrateCapabilitiesFromEnvironment(input: { readonly idleIntervalMs: number; readonly hasPeers: boolean; readonly hasChannelOutput: boolean }): SubstrateCapabilities {
  return {
    autonomy: { idle: { enabled: true, intervalMs: input.idleIntervalMs } },
    scheduledTasks: { create: "explicit-user-request-only", execute: true, cancel: true, update: true },
    conversation: { multiTurn: true, asynchronous: true, peerInitiation: input.hasPeers ? "allowlisted" : "unavailable", peerResume: input.hasPeers },
    output: { text: true, proactiveChannelPost: input.hasChannelOutput }
  };
}

export function buildAgentSubstrate(profile: StaticSubstrateProfile, tools: readonly string[], capabilities: SubstrateCapabilities = defaultSubstrateCapabilities): AgentSubstrate {
  return { ...profile, tools: { replacement: profile.tools.replacement, available: [...toolCapabilities(tools)] }, capabilities };
}

function formatDuration(ms: number): string {
  const hours = Math.max(1, Math.round(ms / 3_600_000));
  return `${String(hours)}時間`;
}

/** Embeds structured values into a short natural-language view; the profile remains authoritative. */
export function substrateView(substrate: AgentSubstrate): SubstrateView {
  const lines = [
    `私の器は ${substrate.body.form} で、replacement は ${substrate.body.replacement}。`,
    `Modelは ${substrate.model.form} で、replacement は ${substrate.model.replacement}。`,
    `Memoryは ${substrate.memory.store} に ${substrate.memory.scope} として保存され、persistence は ${substrate.memory.persistence}、portability は ${substrate.memory.portability}。`,
    `知識は memory=${substrate.knowledge.memory}、conversation=${substrate.knowledge.conversation}、web=${substrate.knowledge.web}。`,
    `Toolのreplacementは ${substrate.tools.replacement}。`,
    `現在使える能力は ${substrate.tools.available.join("、") || "なし"}。`,
    `Agentとしてできること:`,
    `- ${substrate.capabilities.autonomy.idle.enabled ? `${formatDuration(substrate.capabilities.autonomy.idle.intervalMs)}ごとに自律的に考える` : "自律的な定期実行はしない"}`,
    `- Scheduled Task: ${substrate.capabilities.scheduledTasks.create === "explicit-user-request-only" ? "ユーザーから明示された時だけ作成" : "作成不可"}、実行=${substrate.capabilities.scheduledTasks.execute ? "可" : "不可"}、取消=${substrate.capabilities.scheduledTasks.cancel ? "可" : "不可"}、変更=${substrate.capabilities.scheduledTasks.update ? "可" : "不可"}`,
    `- 会話: 複数ターン=${substrate.capabilities.conversation.multiTurn ? "可" : "不可"}、非同期=${substrate.capabilities.conversation.asynchronous ? "可" : "不可"}、peer開始=${substrate.capabilities.conversation.peerInitiation === "allowlisted" ? "allowlistのみ" : "不可"}、peer再開=${substrate.capabilities.conversation.peerResume ? "可" : "不可"}`,
    `- 出力: テキスト=${substrate.capabilities.output.text ? "可" : "不可"}、チャンネルへの能動発話=${substrate.capabilities.output.proactiveChannelPost ? "可" : "不可"}`
  ];
  return { description: lines.join("\n").slice(0, 1_200) };
}
