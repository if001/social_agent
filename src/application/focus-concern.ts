import type { Concern } from "../domain/contracts.js";

export function focusedConcernForIntegration(_result: unknown, concerns: readonly Concern[]): Concern | undefined {
  return concerns.find((concern) => concern.status === "active");
}
