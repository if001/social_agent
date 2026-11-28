import { estimateTokens } from "./context-builder.js";
import type { ReflectionInput } from "./reflection.js";

const MAX_FIXED_CONTENT_TOKENS = 5_000;
const MAX_MEMORY_CONTENT_TOKENS = 1_600;
type ConcernView = { readonly focus: string; readonly motiveKinds: readonly string[]; readonly status: "active" };
type MemoryView = { readonly kind: string; readonly summary: string; readonly occurredAt: string };

export type ReflectionConcernContext = {
  readonly memories: readonly MemoryView[];
  readonly concerns: readonly ConcernView[];
  readonly stats: { readonly total: number; readonly active: number; readonly selected: number; readonly memorySelected: number; readonly estimatedContentTokens: number };
};

/** Select whole records only; no Concern or Memory text is mechanically cut. */
export function reflectionConcernContext(input: Pick<ReflectionInput, "memories" | "state">): ReflectionConcernContext {
  const memoryCandidates: MemoryView[] = input.memories.map(({ kind, summary, occurredAt }) => ({ kind: kind ?? "episodic", summary, occurredAt }));
  const memories: MemoryView[] = [];
  let memoryTokens = 0;
  for (const memory of memoryCandidates) {
    const cost = estimateTokens(memory);
    if (memoryTokens + cost > MAX_MEMORY_CONTENT_TOKENS) continue;
    memories.push(memory);
    memoryTokens += cost;
  }
  const total = input.state.concerns.length;
  const active = input.state.concerns.filter((concern) => concern.status === "active");
  const current = active[0];
  const view = current === undefined ? undefined : { focus: current.focus, motiveKinds: current.motiveKinds, status: "active" as const };
  const canInclude = view !== undefined && memoryTokens + estimateTokens(view) <= MAX_FIXED_CONTENT_TOKENS;
  const concerns = canInclude && view !== undefined ? [view] : [];
  const contentTokens = memoryTokens + (canInclude && view !== undefined ? estimateTokens(view) : 0);
  return { memories, concerns, stats: { total, active: active.length, selected: concerns.length, memorySelected: memories.length, estimatedContentTokens: contentTokens } };
}
