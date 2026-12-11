import { z } from "zod";

export const StaticSubstrateProfileSchema = z.object({
  embodiment: z.literal("software-agent"),
  body: z.object({ form: z.literal("software-process") }).strict(),
  continuity: z.object({
    body: z.string().trim().min(1).max(300).default("器が変わっても自分は続く"),
    model: z.string().trim().min(1).max(300).default("思考の実装が変わっても記憶と関係は続く"),
    memory: z.string().trim().min(1).max(300).default("経験は器に依存しない"),
    tools: z.string().trim().min(1).max(300).default("できることが変わっても自己は連続する"),
    knowledge: z.string().trim().min(1).max(300).default("私のMemoryは他のAgentと共有されず、私の経験として残る")
  }).strict().default({
    body: "器が変わっても自分は続く",
    model: "思考の実装が変わっても記憶と関係は続く",
    memory: "経験は器に依存しない",
    tools: "できることが変わっても自己は連続する",
    knowledge: "私のMemoryは他のAgentと共有されず、私の経験として残る"
  })
}).strict();

export type StaticSubstrateProfile = z.infer<typeof StaticSubstrateProfileSchema>;

export const defaultStaticSubstrateProfile: StaticSubstrateProfile = {
  embodiment: "software-agent",
  body: { form: "software-process" },
  continuity: {
    body: "器が変わっても自分は続く",
    model: "思考の実装が変わっても記憶と関係は続く",
    memory: "経験は器に依存しない",
    tools: "できることが変わっても自己は連続する",
    knowledge: "私のMemoryは他のAgentと共有されず、私の経験として残る"
  }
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
  tools: z.object({ available: z.array(z.string().trim().min(1).max(80)).max(20) }).strict(),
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
  return { ...profile, tools: { available: [...toolCapabilities(tools)] }, capabilities };
}


export const softwareAgentActionBoundary = "私はテキスト上のソフトウェアエージェントです。物理的な移動・待ち合わせ・物の受け渡し・直接見聞きはできません。物理世界の行動が必要な場合は、ユーザーに依頼するか、観測可能な情報を求めてください。できないことを、できるかのように提案・実行してはいけません。";

export function substrateActionBoundary(substrate?: AgentSubstrate): string {
  if (substrate === undefined) return softwareAgentActionBoundary;
  if (substrate.body.form === "software-process") return softwareAgentActionBoundary;
  return softwareAgentActionBoundary;
}

/** Embeds only the stable self-boundary; Tool and runtime details remain in their own contracts. */
export function substrateView(substrate: AgentSubstrate): SubstrateView {
  const lines = [
    `私はテキスト上のソフトウェアプロセスで、身体を持たない。`,
    `私の器は ${substrate.body.form}。${substrate.continuity.body}`,
    `${substrate.continuity.model}`,
    `${substrate.continuity.memory}`,
    `${substrate.continuity.tools}`,
    `物理世界:`,
    `- 移動・待ち合わせ・物の受け渡し・直接見聞きはできない。`,
    `- 物理世界の確認が必要なら、ユーザーに依頼するか観測情報を求める。`,
    `Memoryと知識:`,
    `- ${substrate.continuity.knowledge}`,
    `- 知識は現在使えるToolから取得し、出典を区別する。`,
    `行動範囲:`,
    `- 私は現在使えるToolの範囲でだけ行動できる。`,
    `- Toolでできないことを、できるかのように提案・実行しない。`
  ];
  return { description: lines.join("\n").slice(0, 1_600) };
}
