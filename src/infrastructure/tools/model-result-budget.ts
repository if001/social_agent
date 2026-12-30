import { createHash } from "node:crypto";

export type BoundedModelText = {
  readonly text: string;
  readonly truncated: boolean;
  readonly originalCharacters: number;
  readonly omittedCharacters: number;
  readonly sha256: string;
  /** Suffix fitting the remaining budget; empty when even a compact signal cannot fit. */
  readonly suffix: string;
};

function truncationSuffix(originalCharacters: number, omittedCharacters: number, sha256: string): string {
  return `\n[truncated: originalCharacters=${String(originalCharacters)}, omittedCharacters=${String(omittedCharacters)}, sha256=${sha256}]`;
}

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
    const digest = createHash("sha256").update(text).digest("hex").slice(0, 16);
    if (text.length <= allowed) {
      this.#used.set(runId, used + text.length);
      return { text, truncated: false, originalCharacters: text.length, omittedCharacters: 0, sha256: digest, suffix: "" };
    }
    let keep = allowed;
    let suffix = truncationSuffix(text.length, text.length - keep, digest);
    for (let attempt = 0; attempt < 5 && keep + suffix.length > allowed; attempt += 1) {
      keep = Math.max(0, allowed - suffix.length);
      suffix = truncationSuffix(text.length, text.length - keep, digest);
    }
    if (keep + suffix.length > allowed) {
      // When the remaining budget cannot hold the full metadata, emit only a compact marker and
      // never exceed the limit. Full counts/hash remain on the structured BoundedModelText.
      suffix = "\n[truncated]";
      keep = Math.max(0, allowed - suffix.length);
      if (keep + suffix.length > allowed) { keep = 0; suffix = ""; }
    }
    const clipped = text.slice(0, keep);
    const omittedCharacters = text.length - clipped.length;
    this.#used.set(runId, used + clipped.length + suffix.length);
    return { text: clipped, truncated: true, originalCharacters: text.length, omittedCharacters, sha256: digest, suffix };
  }
}

/** Render the clipped natural-language text with an explicit truncation signal. */
export function modelTextWithLimit(bounded: BoundedModelText): string {
  return `${bounded.text}${bounded.suffix}`;
}
