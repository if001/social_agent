import { and, eq } from "drizzle-orm";

import { computePersonKnowingProfile, type PersonKnowingProfileComputation } from "../../application/person-knowing-profile.js";
import type { PersonModelRepository, PersonTopicClusterRepository } from "../../application/person-model.js";
import { PersonBasicFieldSchema, type PersonBasicField } from "../../domain/contracts.js";
import type { RuntimeDatabase } from "./runtime-database.js";
import { personBasicKnowledge } from "./schema.js";

export class PostgresPersonKnowingProfileService {
  constructor(
    private readonly database: RuntimeDatabase,
    private readonly personModels: PersonModelRepository,
    private readonly clusters: PersonTopicClusterRepository
  ) {}

  async compute(observerAgentId: string, subjectId: string): Promise<PersonKnowingProfileComputation | undefined> {
    if (observerAgentId === subjectId) return undefined;
    const [basicRows, clusterRows, personModel] = await Promise.all([
      this.database.db.select({ field: personBasicKnowledge.field, status: personBasicKnowledge.status }).from(personBasicKnowledge).where(and(eq(personBasicKnowledge.agentId, observerAgentId), eq(personBasicKnowledge.subjectId, subjectId))),
      this.clusters.listClusters(observerAgentId, subjectId),
      this.personModels.find(observerAgentId, subjectId)
    ]);
    const fields = PersonBasicFieldSchema.options.map((field) => ({ field: field as PersonBasicField, status: basicRows.find((row) => row.field === field)?.status as "unknown" | "known" | "stale" | undefined ?? "unknown" }));
    return computePersonKnowingProfile({ subjectId, basicFields: fields, clusters: clusterRows, ...(personModel === undefined ? {} : { personModel }) });
  }
}
