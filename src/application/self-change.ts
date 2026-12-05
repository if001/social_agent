import { z } from "zod";

export const SelfChangeSchema = z.object({
  changed: z.string().trim().min(1).max(320),
  preserved: z.string().trim().min(1).max(240),
  reason: z.string().trim().min(1).max(320),
  uncertainty: z.string().trim().min(1).max(240)
}).strict();
export type SelfChange = z.infer<typeof SelfChangeSchema>;
export type SelfChangeSearchResult = SelfChange & { readonly id: string; readonly occurredAt: string };

export const SelfChangeReflectorOutputSchema = z.object({ selfChange: SelfChangeSchema.optional() }).strict();

export function selfChangeText(change: SelfChange): string {
  return `自己変化: ${change.changed} 保持: ${change.preserved} 理由: ${change.reason} 不確実性: ${change.uncertainty}`;
}
