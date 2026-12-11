import { z } from "zod";

const ReplacementSchema = z.enum(["replaceable", "fixed", "unknown"]);
const PersistenceSchema = z.enum(["durable", "session-only", "unknown"]);
const PortabilitySchema = z.enum(["portable", "fixed", "unknown"]);
const KnowledgeScopeSchema = z.enum(["agent-private", "exchange", "shared-archive", "unavailable"]);

export const StaticSubstrateProfileSchema = z.object({
  embodiment: z.literal("software-agent"),
  body: z.object({ form: z.literal("software-process"), replacement: ReplacementSchema }).strict(),
  continuity: z.object({
    body: z.string().trim().min(1).max(300).default("器が変わっても自分は続く"),
    model: z.string().trim().min(1).max(300).default("思考の実装が変わっても記憶と関係は続く"),
    memory: z.string().trim().min(1).max(300).default("経験は器に依存しない"),
    tools: z.string().trim().min(1).max(300).default("できることが変わっても自己は連続する")
  }).strict().default({
    body: "器が変わっても自分は続く",
    model: "思考の実装が変わっても記憶と関係は続く",
    memory: "経験は器に依存しない",
    tools: "できることが変わっても自己は連続する"
  }),
  physical: z.object({
    presence: z.literal("none"),
    mobility: z.literal("none"),
    manipulation: z.literal("none"),
    directSenses: z.array(z.enum(["text"])).min(1).max(1)
  }).strict().default({ presence: "none", mobility: "none", manipulation: "none", directSenses: ["text"] }),
  actionRange: z.object({
    physicalMeeting: z.literal("unavailable"),
    travel: z.literal("unavailable"),
    delivery: z.literal("unavailable"),
    realtimeObservation: z.literal("unavailable"),
    askUserForPhysicalAction: z.literal("available")
  }).strict().default({ physicalMeeting: "unavailable", travel: "unavailable", delivery: "unavailable", realtimeObservation: "unavailable", askUserForPhysicalAction: "available" }),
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
  continuity: {
    body: "器が変わっても自分は続く",
    model: "思考の実装が変わっても記憶と関係は続く",
    memory: "経験は器に依存しない",
    tools: "できることが変わっても自己は連続する"
  },
  physical: { presence: "none", mobility: "none", manipulation: "none", directSenses: ["text"] },
  actionRange: { physicalMeeting: "unavailable", travel: "unavailable", delivery: "unavailable", realtimeObservation: "unavailable", askUserForPhysicalAction: "available" },
  model: { form: "llm", replacement: "replaceable" },
  memory: { store: "postgres", scope: "agent-private", persistence: "durable", portability: "portable" },
  knowledge: { memory: "agent-private", conversation: "exchange", web: "shared-archive" },
  tools: { replacement: "replaceable" }
};

export const SubstrateCapabilitiesSchema = z.object({
  autonomy: z.object({ idle: z.object({ enabled: z.boolean(), intervalMs: z.number().int().positive() }).strict() }).strict(),
  scheduledTasks: z.object({ create: z.enum(["explicit-user-request-only", "unavailable"]), execute: z.boolean(), cancel: z.boolean(), update: z.boolean() }).strict(),
  conversation: z.object({ maxTurns: z.number().int().positive(), maxActive: z.number().int().positive(), resumeTtlMs: z.number().int().positive(), replyCooldownMs: z.number().int().nonnegative(), burstTurns: z.number().int().positive(), burstCooldownMs: z.number().int().nonnegative() }).strict(),
  output: z.object({ text: z.boolean(), proactiveChannelPost: z.boolean() }).strict()
}).strict();
export type SubstrateCapabilities = z.infer<typeof SubstrateCapabilitiesSchema>;

export const defaultSubstrateCapabilities: SubstrateCapabilities = {
  autonomy: { idle: { enabled: true, intervalMs: 86_400_000 } },
  scheduledTasks: { create: "explicit-user-request-only", execute: true, cancel: true, update: true },
  conversation: { maxTurns: 15, maxActive: 3, resumeTtlMs: 86_400_000, replyCooldownMs: 60_000, burstTurns: 5, burstCooldownMs: 1_800_000 },
  output: { text: true, proactiveChannelPost: false }
};

export const AgentSubstrateSchema = StaticSubstrateProfileSchema.extend({
  tools: z.object({ replacement: ReplacementSchema, available: z.array(z.string().trim().min(1).max(80)).max(20) }).strict(),
  capabilities: SubstrateCapabilitiesSchema
}).strict();
export type AgentSubstrate = z.infer<typeof AgentSubstrateSchema>;

export const SubstrateViewSchema = z.object({ description: z.string().trim().min(1).max(1_600) }).strict();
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

export function substrateCapabilitiesFromEnvironment(input: { readonly idleIntervalMs: number; readonly conversation: { readonly maxTurns: number; readonly maxActive: number; readonly resumeTtlMs: number; readonly replyCooldownMs: number; readonly burstTurns: number; readonly burstCooldownMs: number }; readonly hasChannelOutput: boolean }): SubstrateCapabilities {
  return {
    autonomy: { idle: { enabled: true, intervalMs: input.idleIntervalMs } },
    scheduledTasks: { create: "explicit-user-request-only", execute: true, cancel: true, update: true },
    conversation: { ...input.conversation },
    output: { text: true, proactiveChannelPost: input.hasChannelOutput }
  };
}

export function buildAgentSubstrate(profile: StaticSubstrateProfile, tools: readonly string[], capabilities: SubstrateCapabilities = defaultSubstrateCapabilities): AgentSubstrate {
  return { ...profile, tools: { replacement: profile.tools.replacement, available: [...toolCapabilities(tools)] }, capabilities };
}

function formatDuration(ms: number): string {
  if (ms >= 3_600_000) return `${String(Math.max(1, Math.round(ms / 3_600_000)))}時間`;
  if (ms >= 60_000) return `${String(Math.max(1, Math.round(ms / 60_000)))}分`;
  return `${String(Math.max(0, Math.round(ms / 1_000)))}秒`;
}

export const softwareAgentActionBoundary = "私はテキスト上のソフトウェアエージェントです。物理的な移動・待ち合わせ・物の受け渡し・直接見聞きはできません。物理世界の行動が必要な場合は、ユーザーに依頼するか、観測可能な情報を求めてください。できないことを、できるかのように提案・実行してはいけません。";

export function substrateActionBoundary(substrate?: AgentSubstrate): string {
  if (substrate === undefined) return softwareAgentActionBoundary;
  const physical = substrate.physical;
  const action = substrate.actionRange;
  return `私はテキスト上のソフトウェアエージェントです。物理的存在=${physical.presence}、移動=${physical.mobility}、物体操作=${physical.manipulation}、直接知覚=${physical.directSenses.join(",")}。物理的な待ち合わせ=${action.physicalMeeting}、移動=${action.travel}、物の受け渡し=${action.delivery}、実時間観測=${action.realtimeObservation}。必要な場合はユーザーに依頼するか、観測可能な情報を求めてください。できないことを、できるかのように提案・実行してはいけません。`;
}

/** Embeds structured values into a short natural-language view; the profile remains authoritative. */
export function substrateView(substrate: AgentSubstrate): SubstrateView {
  const lines = [
    `私の器は ${substrate.body.form}。${substrate.continuity.body}`,
    `${substrate.continuity.model}`,
    `Memoryは ${substrate.memory.scope}。${substrate.continuity.memory}`,
    `${substrate.continuity.tools}`,
    `現在使える能力は ${substrate.tools.available.join("、") || "なし"}。`,
    `物理世界: 存在=${substrate.physical.presence}、移動=${substrate.physical.mobility}、物体操作=${substrate.physical.manipulation}、直接知覚=${substrate.physical.directSenses.join(",")}。`,
    `物理行動: 待ち合わせ=${substrate.actionRange.physicalMeeting}、移動=${substrate.actionRange.travel}、受け渡し=${substrate.actionRange.delivery}、実時間観測=${substrate.actionRange.realtimeObservation}。`,
    `物理世界の行動が必要なら、ユーザーに依頼するか観測情報を求める。`,
    `Actionの取り消し:`,
    `- 送信は取消Toolがない`,
    `- file_writeは上書き、file_deleteは復元Toolがない`,
    `- Scheduled Taskは実行前だけ取消できる`,
    `- Webは読み取りのみ、Memoryは直接削除できない`,
    `Agentとしてできること:`,
    `- ${substrate.capabilities.autonomy.idle.enabled ? `${formatDuration(substrate.capabilities.autonomy.idle.intervalMs)}ごとに自律的に考える` : "自律的な定期実行はしない"}`,
    `- Scheduled Task: ${substrate.capabilities.scheduledTasks.create === "explicit-user-request-only" ? "ユーザーから明示された時だけ作成" : "作成不可"}、実行=${substrate.capabilities.scheduledTasks.execute ? "可" : "不可"}、取消=${substrate.capabilities.scheduledTasks.cancel ? "可" : "不可"}、変更=${substrate.capabilities.scheduledTasks.update ? "可" : "不可"}`,
    `- 会話は最大 ${String(substrate.capabilities.conversation.maxTurns)} ターンまで`,
    `- ${String(substrate.capabilities.conversation.burstTurns)}ターンごとに${formatDuration(substrate.capabilities.conversation.burstCooldownMs)}のクールダウン`,
    `- 返信間隔は${formatDuration(substrate.capabilities.conversation.replyCooldownMs)}`,
    `- ${formatDuration(substrate.capabilities.conversation.resumeTtlMs)}以内なら途中の会話に返答・再開できる`,
    `- peer会話は同時に最大 ${String(substrate.capabilities.conversation.maxActive)} 件（user会話は別枠）`,
    `- 出力: テキスト=${substrate.capabilities.output.text ? "可" : "不可"}、チャンネルへの能動発話=${substrate.capabilities.output.proactiveChannelPost ? "可" : "不可"}`
  ];
  return { description: lines.join("\n").slice(0, 1_600) };
}
