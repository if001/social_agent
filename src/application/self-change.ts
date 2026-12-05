import { z } from "zod";

export const SelfChangeSchema = z.object({
  changed: z.string().trim().min(1).max(800),
  preserved: z.string().trim().min(1).max(800),
  reason: z.string().trim().min(1).max(800),
  uncertainty: z.string().trim().min(1).max(800)
}).strict();
export type SelfChange = z.infer<typeof SelfChangeSchema>;

export const SelfChangeReflectorOutputSchema = z.object({ selfChange: SelfChangeSchema.optional() }).strict();
