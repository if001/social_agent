import type { PersonModelView } from "../domain/contracts.js";

/** Persistence boundary for self/other person models. */
export interface PersonModelRepository {
  find(observerAgentId: string, subjectId: string): Promise<PersonModelView | undefined>;
  list(observerAgentId: string): Promise<readonly PersonModelView[]>;
  upsert(observerAgentId: string, subjectId: string, changes: readonly {
    readonly aspect: "character" | "values" | "communicationStyle" | "boundaries" | "stance";
    readonly summary: string;
    readonly confidence: "confirmed" | "inferred" | "uncertain";
    readonly operation: "upsert" | "remove";
  }[]): Promise<PersonModelView>;
}
