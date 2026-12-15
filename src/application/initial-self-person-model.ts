import type { InitialSelfConfig, PersonModelChange } from "../domain/contracts.js";

/** Build the self person-model changes from the configured self model. */
export function initialSelfPersonModelChanges(config: InitialSelfConfig): readonly PersonModelChange[] {
  const self = config.personModels.find(({ subjectId }) => subjectId === config.agent.id);
  if (self === undefined) throw new Error(`Self person model is required: ${config.agent.id}`);
  return self.aspects.map(({ aspect, summary, confidence }) => ({ aspect, summary, confidence, operation: "upsert" as const }));
}
