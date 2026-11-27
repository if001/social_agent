import { AgentDesireSchema, ConcernMotiveKindsSchema, ResolvedConcernProposalSchema } from "../domain/contracts.js";

/** Converts persisted pre-109 run JSON before the old reader is removed. */
export function migrateRunResultConcernShape(value: unknown): unknown {
  if (typeof value !== "object" || value === null || Array.isArray(value)) throw new Error("Agent run result is not an object");
  const result = value as Record<string, unknown>;
  if (typeof result.output !== "object" || result.output === null || Array.isArray(result.output)) return value;
  const output = result.output as Record<string, unknown>;
  const desire = typeof output.desire === "string" ? AgentDesireSchema.parse({ focus: output.desire, intention: "express" }) : output.desire;
  const proposals = Array.isArray(result.concernProposals) ? result.concernProposals.filter((proposal) => ResolvedConcernProposalSchema.safeParse(proposal).success) : result.concernProposals;
  if (desire === output.desire && proposals === result.concernProposals) return value;
  return { ...result, output: { ...output, desire }, ...(proposals === undefined ? {} : { concernProposals: proposals }) };
}

/** Old rows have no trustworthy motive classification, so preserve that fact. */
export function migrateConcernMotiveKinds(value: unknown): readonly string[] {
  return ConcernMotiveKindsSchema.safeParse(value).success ? ConcernMotiveKindsSchema.parse(value) : [];
}
