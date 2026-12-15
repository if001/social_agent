import type { InitialSelfConfig, PersonModelAspect, PersonModelChange } from "../domain/contracts.js";

/** Build the self person-model changes from the configured self model. */
export function initialSelfPersonModelChanges(config: InitialSelfConfig): readonly PersonModelChange[] {
  const self = config.personModels.find(({ subjectId }) => subjectId === config.agent.id);
  if (self === undefined) throw new Error(`Self person model is required: ${config.agent.id}`);
  return Object.entries(self.aspects).flatMap(([aspect, value]) => value === undefined ? [] : [{ aspect: aspect as PersonModelAspect, summary: value.summary, confidence: value.confidence, operation: "upsert" as const }]);
}
