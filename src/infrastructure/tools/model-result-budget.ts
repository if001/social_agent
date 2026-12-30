import { createHash } from "node:crypto";

export type BoundedModelText = {
  readonly text: string;
  readonly truncated: boolean;
  readonly originalCharacters: number;
  readonly omittedCharacters: number;
  readonly sha256: string;
  /** Suffix fitting the remaining budget; empty when even a compact signal cannot fit. */
  readonly suffix: string;
  /** False means even the full metadata does not fit and the caller must fail the result. */
  readonly signalComplete: boolean;
};

function truncationSuffix(originalCharacters: number, omittedCharacters: number, sha256: string): string {
  return `\n[truncated: originalCharacters=${String(originalCharacters)}, omittedCharacters=${String(omittedCharacters)}, sha256=${sha256}]`;
}

/** Character count reserved for the full truncation signal at a given original-text length. */
export function truncationSignalCharacters(originalCharacters: number): number {
  return truncationSuffix(originalCharacters, originalCharacters, "0000000000000000").length;
}

/** Shared per-Run budget for the model-facing success results of MCP and RSS/Atom Tools. */
export class ModelResultBudget {
  readonly #used = new Map<string, number>();
  readonly #tails = new Map<string, Promise<void>>();
  readonly #runLimit: number;

  constructor(runLimit: number) {
    if (!Number.isInteger(runLimit) || runLimit < 0) throw new Error("Model result Run limit must be a non-negative integer");
    this.#runLimit = runLimit;
  }

  remaining(runId: string): number {
    return Math.max(0, this.#runLimit - (this.#used.get(runId) ?? 0));
  }

  /** Serialize capacity checks with the fetch and the final budget charge for one Run. */
  async exclusive<T>(runId: string, work: () => T | Promise<T>): Promise<T> {
    const previous = this.#tails.get(runId) ?? Promise.resolve();
    let release!: () => void;
    const gate = new Promise<void>((resolve) => { release = resolve; });
    const tail = previous.then(() => gate);
    this.#tails.set(runId, tail);
    await previous;
    try { return await work(); }
    finally {
      release();
      if (this.#tails.get(runId) === tail) this.#tails.delete(runId);
    }
  }

  take(runId: string, text: string, callLimit: number): BoundedModelText {
    if (!Number.isInteger(callLimit) || callLimit < 0) throw new Error("Model result call limit must be a non-negative integer");
    const used = this.#used.get(runId) ?? 0;
    const allowed = Math.max(0, Math.min(callLimit, this.#runLimit - used));
    const digest = createHash("sha256").update(text).digest("hex").slice(0, 16);
    if (text.length <= allowed) {
      this.#used.set(runId, used + text.length);
      return { text, truncated: false, originalCharacters: text.length, omittedCharacters: 0, sha256: digest, suffix: "", signalComplete: true };
    }
    let keep = allowed;
    let suffix = truncationSuffix(text.length, text.length - keep, digest);
    for (let attempt = 0; attempt < 5 && keep + suffix.length > allowed; attempt += 1) {
      keep = Math.max(0, allowed - suffix.length);
      suffix = truncationSuffix(text.length, text.length - keep, digest);
    }
    if (keep + suffix.length > allowed) {
      // There is not enough remaining character budget even for the required truncation signal.
      // Do not return an empty or signal-less success: the caller surfaces LIMIT_EXCEEDED instead.
      return { text: "", truncated: true, originalCharacters: text.length, omittedCharacters: text.length, sha256: digest, suffix: "", signalComplete: false };
    }
    const clipped = text.slice(0, keep);
    const omittedCharacters = text.length - clipped.length;
    this.#used.set(runId, used + clipped.length + suffix.length);
    return { text: clipped, truncated: true, originalCharacters: text.length, omittedCharacters, sha256: digest, suffix, signalComplete: true };
  }
}

/** Render the clipped natural-language text with an explicit truncation signal. */
export function modelTextWithLimit(bounded: BoundedModelText): string {
  return `${bounded.text}${bounded.suffix}`;
}
