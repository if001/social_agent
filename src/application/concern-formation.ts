import { z } from "zod";

import { ConcernMotiveKindsSchema, CurrentConcernFocusSchema, type Mood, type Self } from "../domain/contracts.js";

/** A minimal semantic formation decision. Runtime owns IDs, status and history. */
export const ConcernFormationCandidateSchema = z.object({
  focus: CurrentConcernFocusSchema,
  motiveKinds: ConcernMotiveKindsSchema
}).strict().describe("現在の自分を次の複数Eventにわたり動かす、新しい一つのConcern");
export type ConcernFormationCandidate = z.infer<typeof ConcernFormationCandidateSchema>;

export type ConcernFormationInput = {
  readonly agentId: string;
  readonly self: Self;
  readonly mood: Mood;
  readonly experience?: { readonly summary: string; readonly facts: readonly string[] };
  readonly memories: readonly { readonly content: string }[];
  readonly previousConcern?: { readonly focus: string; readonly motiveKinds: readonly string[] };
};

export interface ConcernFormationModel {
  form(input: ConcernFormationInput, signal: AbortSignal): Promise<ConcernFormationCandidate>;
}
