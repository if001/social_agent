import { and, count, eq, inArray, isNull, ne } from "drizzle-orm";

import { concernActivities, concerns } from "../infrastructure/persistence/schema.js";
import type { RuntimeDatabase } from "../infrastructure/persistence/runtime-database.js";

export type ConcernSingleActiveMigrationInput = {
  readonly apply: boolean;
  readonly agentId?: string;
};

export type ConcernSingleActiveMigrationSummary = {
  readonly statusCounts: Readonly<Record<string, number>>;
  readonly concernsToDeactivate: number;
  readonly legacyActivities: number;
  readonly apply: boolean;
  readonly agentId: string;
};

/**
 * Converts the former multi-state Concern rows to the current contract:
 * historical rows are inactive and a later Concern Formation creates the
 * single current active Concern.  The operation is intentionally idempotent.
 */
export async function migrateConcernsToSingleActive(
  database: RuntimeDatabase,
  input: ConcernSingleActiveMigrationInput
): Promise<ConcernSingleActiveMigrationSummary> {
  const visibleWhere = and(
    isNull(concerns.deletedAt),
    input.agentId === undefined ? undefined : eq(concerns.agentId, input.agentId)
  );
  const statuses = await database.db
    .select({ status: concerns.status, count: count() })
    .from(concerns)
    .where(visibleWhere)
    .groupBy(concerns.status)
    .orderBy(concerns.status);
  const nonInactiveWhere = and(visibleWhere, ne(concerns.status, "inactive"));
  const nonInactive = await database.db.select({ count: count() }).from(concerns).where(nonInactiveWhere);
  const legacyActivities = await database.db
    .select({ count: count() })
    .from(concernActivities)
    .where(inArray(concernActivities.kind, ["status-changed", "removed", "closed"]));
  const summary = {
    statusCounts: Object.fromEntries(statuses.map(({ status, count: rowCount }) => [status, rowCount])),
    concernsToDeactivate: nonInactive[0]?.count ?? 0,
    legacyActivities: legacyActivities[0]?.count ?? 0,
    apply: input.apply,
    agentId: input.agentId ?? "all"
  };
  if (!input.apply) return summary;

  await database.transaction(async (transaction) => {
    await transaction.update(concerns).set({ status: "inactive", updatedAt: new Date() }).where(nonInactiveWhere);
    await transaction
      .update(concernActivities)
      .set({ kind: "deactivated" })
      .where(inArray(concernActivities.kind, ["status-changed", "removed", "closed"]));
  });
  return summary;
}
