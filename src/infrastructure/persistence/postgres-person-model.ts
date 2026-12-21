import { and, asc, eq, sql } from "drizzle-orm";

import type { PersonModelRepository } from "../../application/person-model.js";
import { DomainError, PersonModelViewSchema, type PersonModelAspect, type PersonModelChange, type PersonModelView } from "../../domain/contracts.js";
import type { IdGenerator } from "../../application/ports.js";
import type { RuntimeDatabase } from "./runtime-database.js";
import { agents, personModelAspects, personModels } from "./schema.js";
import { recordPersonModelAspectHistory } from "./postgres-person-model-history.js";

export class PostgresPersonModelRepository implements PersonModelRepository {
  constructor(private readonly database: RuntimeDatabase, private readonly ids: IdGenerator, private readonly now: () => Date) {}

  async find(observerAgentId: string, subjectId: string): Promise<PersonModelView | undefined> {
    const rows = await this.database.db.select().from(personModels).where(and(eq(personModels.observerAgentId, observerAgentId), eq(personModels.subjectId, subjectId))).limit(1);
    const row = rows[0];
    return row === undefined ? undefined : this.#view(row);
  }

  async list(observerAgentId: string): Promise<readonly PersonModelView[]> {
    const rows = await this.database.db.select().from(personModels).where(eq(personModels.observerAgentId, observerAgentId)).orderBy(asc(personModels.subjectId));
    return Promise.all(rows.map((row) => this.#view(row)));
  }

  async upsert(observerAgentId: string, subjectId: string, changes: readonly PersonModelChange[]): Promise<PersonModelView> {
    await this.#validateSubject(subjectId);
    const at = this.now();
    await this.database.transaction(async (tx) => {
      const existing = (await tx.select().from(personModels).where(and(eq(personModels.observerAgentId, observerAgentId), eq(personModels.subjectId, subjectId))).limit(1))[0];
      const modelId = existing?.id ?? this.ids.next();
      if (existing === undefined) {
        await tx.insert(personModels).values({ id: modelId, observerAgentId, subjectId, version: 0, createdAt: at, updatedAt: at });
      }
      for (const change of changes) {
        const before = (await tx.select({ summary: personModelAspects.summary }).from(personModelAspects).where(and(eq(personModelAspects.personModelId, modelId), eq(personModelAspects.aspect, change.aspect))).limit(1))[0];
        if (change.operation === "remove") {
          await tx.delete(personModelAspects).where(and(eq(personModelAspects.personModelId, modelId), eq(personModelAspects.aspect, change.aspect)));
          await recordPersonModelAspectHistory(tx, { agentId: observerAgentId, personModelId: modelId, subjectId, aspect: change.aspect, operation: "remove", ...(before === undefined ? {} : { beforeSummary: before.summary }), sourceKind: "runtime", changedAt: at });
        } else {
          await tx.insert(personModelAspects).values({ personModelId: modelId, aspect: change.aspect, summary: change.summary, evidenceMemoryIds: [], evidenceEventIds: [], sourceKind: "runtime", createdAt: at, updatedAt: at })
            .onConflictDoUpdate({ target: [personModelAspects.personModelId, personModelAspects.aspect], set: { summary: change.summary, evidenceMemoryIds: [], evidenceEventIds: [], sourceKind: "runtime", updatedAt: at } });
          await recordPersonModelAspectHistory(tx, { agentId: observerAgentId, personModelId: modelId, subjectId, aspect: change.aspect, operation: "upsert", ...(before === undefined ? {} : { beforeSummary: before.summary }), afterSummary: change.summary, sourceKind: "runtime", changedAt: at });
        }
      }
      await tx.update(personModels).set({ version: sql`${personModels.version}+1`, updatedAt: at }).where(eq(personModels.id, modelId));
    });
    const saved = await this.find(observerAgentId, subjectId);
    if (saved === undefined) throw new DomainError("NOT_FOUND", "Person model was not saved");
    return saved;
  }

  async #validateSubject(subjectId: string): Promise<void> {
    if (subjectId === "user-main") return;
    const row = (await this.database.db.select({ id: agents.id }).from(agents).where(eq(agents.id, subjectId)).limit(1))[0];
    if (row === undefined) throw new DomainError("VALIDATION", `Unknown subject_id: ${subjectId}`);
  }

  async #view(row: typeof personModels.$inferSelect): Promise<PersonModelView> {
    const aspects = await this.database.db.select().from(personModelAspects).where(eq(personModelAspects.personModelId, row.id));
    return PersonModelViewSchema.parse({
      id: row.id,
      observerAgentId: row.observerAgentId,
      subjectId: row.subjectId,
      version: row.version,
      aspects: aspects.filter(({ summary }) => summary.trim() !== "").map(({ aspect, summary, updatedAt, sourceKind, evidenceMemoryIds, evidenceEventIds, sourceReflectionId }) => ({ aspect: aspect as PersonModelAspect, summary, updatedAt: updatedAt.toISOString(), sourceKind: sourceKind as "initial-self" | "reflection" | "runtime" | "backfill" | "unknown", evidenceMemoryIds: (evidenceMemoryIds as string[] | null) ?? [], evidenceEventIds: (evidenceEventIds as string[] | null) ?? [], ...(sourceReflectionId === null ? {} : { sourceReflectionId }) }))
    });
  }
}
