import type { Logger } from "../../observability/logger.js";

export { normalizeModelOutput, parseNormalizedModelOutput, safeParseNormalizedModelOutput, type ModelOutputNormalization } from "../../domain/model-output-normalizer.js";
import type { ModelOutputNormalization } from "../../domain/model-output-normalizer.js";

/** Records only JSON-pointer-like field paths, never discarded model values. */
export function logDiscardedModelFields(logger: Logger, step: string, normalization: ModelOutputNormalization, context: Readonly<Record<string, string | number | boolean | undefined>> = {}): void {
  if (normalization.discardedFieldPaths.length === 0) return;
  logger.log("info", step, { ...context, fieldCount: normalization.discardedFieldPaths.length, fields: JSON.stringify(normalization.discardedFieldPaths) });
}
