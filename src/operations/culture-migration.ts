import { and, eq, inArray, sql } from "drizzle-orm";

import type { CultureFile } from "../domain/contracts.js";
import { agentStates, memories } from "../infrastructure/persistence/schema.js";
import { seedInitialMemories, type MemoryWriteTransaction } from "../infrastructure/persistence/memory-write-repository.js";
import { cultureMemorySeeds, cultureStanceFromConfig } from "./culture.js";

/**
 * Adds culture Memory seeds and a missing cultureStance for one Agent.
 * The caller supplies the transaction and timestamp so startup and migration
 * remain separate concerns. Existing non-empty stance is never overwritten.
 */
export function cultureMigrationPlan(
  payloadAgents: Readonly<Record<string, readonly { readonly themeId: string; readonly stance: string }[]>>,
  culture: CultureFile
): readonly { readonly agentId: string; readonly stances: readonly { readonly themeId: string; readonly stance: string }[] }[] {
  const agentIds = [...new Set([...Object.keys(payloadAgents), ...Object.keys(culture.stances)])];
  return agentIds.map((agentId) => ({ agentId, stances: payloadAgents[agentId] ?? cultureStanceFromConfig(culture, agentId) }));
}

export async function missingCultureMemorySeeds(
  client: MemoryWriteTransaction,
  agentId: string,
  culture: CultureFile | undefined,
  at: Date
): Promise<readonly { readonly id: string; readonly kind: "common-ground" | "self-related"; readonly content: string; readonly occurredAt: Date }[]> {
  if (culture === undefined) return [];
  const seeds = cultureMemorySeeds(agentId, culture, at);
  if (seeds.length === 0) return [];
  const existing = await client.select({ id: memories.id }).from(memories).where(inArray(memories.id, seeds.map(({ id }) => id)));
  const present = new Set(existing.map(({ id }) => id));
  return seeds.filter(({ id }) => !present.has(id)).map((seed) => ({ id: seed.id, kind: seed.kind, content: seed.content, occurredAt: new Date(seed.occurredAt) }));
}

export async function migrateCultureForAgent(
  client: MemoryWriteTransaction,
  agentId: string,
  culture: CultureFile | undefined,
  stances: readonly { readonly themeId: string; readonly stance: string }[],
  at: Date
): Promise<{ readonly memorySeedCount: number; readonly stanceUpdated: boolean }> {
  const missing = await missingCultureMemorySeeds(client, agentId, culture, at);
  if (missing.length > 0) await seedInitialMemories(client, agentId, missing);
  const memorySeedCount = missing.length;
  if (stances.length === 0) return { memorySeedCount, stanceUpdated: false };
  const updated = await client.update(agentStates)
    .set({ cultureStance: [...stances], updatedAt: at })
    .where(and(eq(agentStates.agentId, agentId), sql`${agentStates.cultureStance} = '[]'::jsonb`))
    .returning({ agentId: agentStates.agentId });
  return { memorySeedCount, stanceUpdated: updated.length > 0 };
}
