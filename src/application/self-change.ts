import { z } from "zod";

export const SelfChangeSchema = z.object({
  changed: z.string().trim().min(1).max(800),
  preserved: z.string().trim().min(1).max(800),
  reason: z.string().trim().min(1).max(800),
  uncertainty: z.string().trim().min(1).max(800)
}).strict();
export type SelfChange = z.infer<typeof SelfChangeSchema>;

export const SelfChangeReflectorOutputSchema = z.object({ selfChange: SelfChangeSchema.optional() }).strict();

/** Creates a bounded observation from already-semantic change labels. */
export function selfChangeFromChanges(changes: readonly { readonly target: string; readonly operation: string }[]): z.infer<typeof SelfChangeReflectorOutputSchema> {
  const labels: Record<string, string> = { self: "Self", relationships: "Relationship", concerns: "Concern" };
  const targets = [...new Set(changes.filter(({ target }) => labels[target] !== undefined).map(({ target }) => labels[target] as string))];
  if (targets.length === 0) return {};
  return { selfChange: {
    changed: `${targets.join("・")}が更新された`,
    preserved: "Self・Relationship・Concernの他の部分は維持された",
    reason: "Reflectionが経験とMemoryを照合して更新した",
    uncertainty: "更新の詳細な因果と、どの程度自分が変わったかはまだ不明である"
  } };
}
