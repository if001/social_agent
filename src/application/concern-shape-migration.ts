import { AgentDesireSchema, ConcernMotiveKindsSchema } from "../domain/contracts.js";

/** Converts persisted pre-109 run JSON before the old reader is removed. */
export function migrateRunResultConcernShape(value: unknown): unknown {
  if (typeof value !== "object" || value === null || Array.isArray(value)) throw new Error("Agent run result is not an object");
  const result = value as Record<string, unknown>;
  if (typeof result.output !== "object" || result.output === null || Array.isArray(result.output)) return value;
  const output = result.output as Record<string, unknown>;
  const desire = typeof output.desire === "string" ? AgentDesireSchema.parse({ focus: output.desire, intention: "express" }) : output.desire;
  const rest: Record<string, unknown> = { ...result };
  delete rest.concernProposals;
  return { ...rest, output: { ...output, desire } };
}

/** Old rows have no trustworthy motive classification, so preserve that fact. */
export function migrateConcernMotiveKinds(value: unknown): readonly string[] {
  return ConcernMotiveKindsSchema.safeParse(value).success ? ConcernMotiveKindsSchema.parse(value) : [];
}
