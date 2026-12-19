import { and, desc, eq, inArray } from "drizzle-orm";

import { EmotionEpisodeSchema, type EmotionEpisode } from "../../domain/emotion.js";
import type { RuntimeDatabase } from "./runtime-database.js";
import { emotionEpisodes } from "./schema.js";

type EmotionEpisodeDb = RuntimeDatabase["db"] | Parameters<Parameters<RuntimeDatabase["transaction"]>[0]>[0];

function toEpisode(row: typeof emotionEpisodes.$inferSelect): EmotionEpisode {
  return EmotionEpisodeSchema.parse({
    id: row.id,
    agentId: row.agentId,
    emotion: row.emotion,
    targetKind: row.targetKind,
    targetLabel: row.targetLabel,
    ...(row.targetId === null ? {} : { targetId: row.targetId }),
    ...(row.causeLabel === null ? {} : { causeLabel: row.causeLabel }),
    ...(row.causeEventId === null ? {} : { causeEventId: row.causeEventId }),
    sourceKinds: row.sourceKinds,
    intensity: row.intensity,
    status: row.status,
    origin: row.origin,
    ...(row.resolvedAt === null ? {} : { resolvedAt: row.resolvedAt.toISOString() }),
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString()
  });
}

export class PostgresEmotionEpisodeRepository {
  constructor(private readonly database: EmotionalDatabase) {}

  async saveChanges(changes: readonly EmotionEpisode[]): Promise<void> {
    if (changes.length === 0) return;
    for (const episode of changes) {
      const values = {
        id: episode.id,
        agentId: episode.agentId,
        emotion: episode.emotion,
        targetKind: episode.targetKind,
        targetLabel: episode.targetLabel,
        targetId: episode.targetId ?? null,
        causeLabel: episode.causeLabel ?? null,
        causeEventId: episode.causeEventId ?? null,
        sourceKinds: episode.sourceKinds,
        intensity: episode.intensity,
        status: episode.status,
        origin: episode.origin,
        resolvedAt: episode.resolvedAt === undefined ? null : new Date(episode.resolvedAt),
        createdAt: new Date(episode.createdAt),
        updatedAt: new Date(episode.updatedAt)
      };
      await this.database.db.insert(emotionEpisodes).values(values).onConflictDoUpdate({
        target: emotionEpisodes.id,
        set: {
          targetKind: values.targetKind,
          targetLabel: values.targetLabel,
          targetId: values.targetId,
          causeLabel: values.causeLabel,
          causeEventId: values.causeEventId,
          sourceKinds: values.sourceKinds,
          intensity: values.intensity,
          status: values.status,
          origin: values.origin,
          resolvedAt: values.resolvedAt,
          updatedAt: values.updatedAt
        }
      });
    }
  }

  async list(agentId: string, statuses: readonly EmotionEpisode["status"][] = ["active", "residual"], limit = 20): Promise<readonly EmotionEpisode[]> {
    if (statuses.length === 0) return [];
    const rows = await this.database.db.select().from(emotionEpisodes)
      .where(and(eq(emotionEpisodes.agentId, agentId), inArray(emotionEpisodes.status, [...statuses])))
      .orderBy(desc(emotionEpisodes.intensity), desc(emotionEpisodes.updatedAt), desc(emotionEpisodes.id))
      .limit(Math.max(1, Math.min(limit, 100)));
    return rows.map(toEpisode);
  }

  async listAll(agentId: string, statuses: readonly EmotionEpisode["status"][] = ["active", "residual"]): Promise<readonly EmotionEpisode[]> {
    if (statuses.length === 0) return [];
    const rows = await this.database.db.select().from(emotionEpisodes)
      .where(and(eq(emotionEpisodes.agentId, agentId), inArray(emotionEpisodes.status, [...statuses])))
      .orderBy(desc(emotionEpisodes.intensity), desc(emotionEpisodes.updatedAt), desc(emotionEpisodes.id));
    return rows.map(toEpisode);
  }
}

export type EmotionalDatabase = { readonly db: EmotionEpisodeDb };
