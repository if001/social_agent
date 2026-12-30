import { createHash } from "node:crypto";

export type BoundedModelText = {
  readonly text: string;
  readonly truncated: boolean;
  readonly originalCharacters: number;
  readonly omittedCharacters: number;
  readonly sha256: string;
};

/** Shared per-Run budget for the model-facing success results of MCP and RSS/Atom Tools. */
export class ModelResultBudget {
  readonly #used = new Map<string, number>();
  readonly #runLimit: number;

  constructor(runLimit: number) {
    if (!Number.isInteger(runLimit) || runLimit < 0) throw new Error("Model result Run limit must be a non-negative integer");
    this.#runLimit = runLimit;
  }

  take(runId: string, text: string, callLimit: number): BoundedModelText {
    if (!Number.isInteger(callLimit) || callLimit < 0) throw new Error("Model result call limit must be a non-negative integer");
    const used = this.#used.get(runId) ?? 0;
    const allowed = Math.max(0, Math.min(callLimit, this.#runLimit - used));
    const clipped = text.length > allowed ? text.slice(0, allowed) : text;
    const truncated = clipped.length < text.length;
    this.#used.set(runId, used + clipped.length);
    const digest = createHash("sha256").update(text).digest("hex").slice(0, 16);
    return { text: clipped, truncated, originalCharacters: text.length, omittedCharacters: text.length - clipped.length, sha256: digest };
  }
}

/** Render the clipped natural-language text with an explicit truncation signal. */
export function modelTextWithLimit(bounded: BoundedModelText): string {
  if (!bounded.truncated) return bounded.text;
  return `${bounded.text}\n[truncated: originalCharacters=${String(bounded.originalCharacters)}, omittedCharacters=${String(bounded.omittedCharacters)}, sha256=${bounded.sha256}]`;
}
