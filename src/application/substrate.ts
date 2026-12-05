import { z } from "zod";

export const AgentSubstrateSchema = z.object({
  body: z.string().trim().min(1).max(120),
  replaceable: z.boolean(),
  instanceBound: z.boolean(),
  persistentMemory: z.boolean(),
  sharedKnowledge: z.array(z.string().trim().min(1).max(240)).max(8),
  tools: z.array(z.string().trim().min(1).max(120)).max(20)
}).strict();
export type AgentSubstrate = z.infer<typeof AgentSubstrateSchema>;

export function buildAgentSubstrate(input: {
  readonly relationships: readonly { readonly description: string }[];
  readonly tools: readonly string[];
}): AgentSubstrate {
  return {
    body: "software-agent",
    replaceable: true,
    instanceBound: true,
    persistentMemory: true,
    sharedKnowledge: input.relationships.map(({ description }) => description.slice(0, 240)).slice(0, 8),
    tools: input.tools.slice(0, 20)
  };
}
