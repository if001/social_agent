import type { InitialSelfConfig, PersonModelChange } from "../domain/contracts.js";

/** Temporary bridge from the old initial-self YAML fields to the new self person model. */
export function initialSelfPersonModelChanges(config: InitialSelfConfig): readonly PersonModelChange[] {
  const character = [config.family.sharedDisposition, config.agent.initialDisposition].join("\n").slice(0, 1000);
  const values = (config.agent.selfStory ?? [config.agent.selfNarrative, config.agent.selfContinuity].join("\n")).slice(0, 1000);
  return [
    { aspect: "character", summary: character, confidence: "confirmed", operation: "upsert" },
    { aspect: "values", summary: values, confidence: "inferred", operation: "upsert" }
  ];
}
