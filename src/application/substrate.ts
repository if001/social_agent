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

export const AgentSubstrateSchema = StaticSubstrateProfileSchema.extend({
  tools: z.object({ replacement: ReplacementSchema, available: z.array(z.string().trim().min(1).max(80)).max(20) }).strict()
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

export function buildAgentSubstrate(profile: StaticSubstrateProfile, tools: readonly string[]): AgentSubstrate {
  return { ...profile, tools: { replacement: profile.tools.replacement, available: [...toolCapabilities(tools)] } };
}

/** Embeds structured values into a short natural-language view; the profile remains authoritative. */
export function substrateView(substrate: AgentSubstrate): SubstrateView {
  const lines = [
    `私の器は ${substrate.body.form} で、replacement は ${substrate.body.replacement}。`,
    `Modelは ${substrate.model.form} で、replacement は ${substrate.model.replacement}。`,
    `Memoryは ${substrate.memory.store} に ${substrate.memory.scope} として保存され、persistence は ${substrate.memory.persistence}、portability は ${substrate.memory.portability}。`,
    `知識は memory=${substrate.knowledge.memory}、conversation=${substrate.knowledge.conversation}、web=${substrate.knowledge.web}。`,
    `Toolのreplacementは ${substrate.tools.replacement}。`,
    `現在使える能力は ${substrate.tools.available.join("、") || "なし"}。`
  ];
  return { description: lines.join("\n").slice(0, 1_200) };
}
