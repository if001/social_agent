import { DomainError } from "../../domain/contracts.js";
import { renderToolResultForModel } from "../agent/tool-result-model-view.js";
import { toModelRecordView } from "../agent/model-record-view.js";
import { modelTextWithLimit, truncationSignalCharacters, type ModelResultBudget } from "./model-result-budget.js";

export type BoundedToolResult = { readonly raw: unknown; readonly model: string };

/** Reject before a fetch when the remaining budget cannot even hold a required truncation signal. */
export function assertModelResultCapacity(budget: ModelResultBudget, runId: string, callLimit: number, maximumOriginalCharacters: number): void {
  const capacity = Math.min(budget.remaining(runId), callLimit);
  if (capacity < truncationSignalCharacters(maximumOriginalCharacters)) throw new DomainError("LIMIT_EXCEEDED", "The remaining model result budget is too small to include a truncation signal");
}

/** Keep raw audit data while making the model-facing natural-language view bounded per call and per Run. */
export function boundToolResult(raw: unknown, runId: string, callLimit: number, budget: ModelResultBudget): BoundedToolResult {
  const rendered = renderToolResultForModel(toModelRecordView(raw));
  const bounded = budget.take(runId, rendered, callLimit);
  if (bounded.truncated && !bounded.signalComplete) throw new DomainError("LIMIT_EXCEEDED", "The remaining model result budget is too small to include a truncation signal");
  return { raw, model: modelTextWithLimit(bounded) };
}

export function modelFromBoundedToolResult(value: unknown): string {
  if (typeof value !== "object" || value === null || !("model" in value) || typeof (value as { readonly model?: unknown }).model !== "string") {
    throw new Error("Bounded Tool result is missing its model view");
  }
  return (value as { readonly model: string }).model;
}
