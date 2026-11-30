import type { CultureFile } from "../domain/contracts.js";
import { seedInitialMemories, type MemoryWriteTransaction } from "../infrastructure/persistence/memory-write-repository.js";

export type CultureClient = MemoryWriteTransaction;

export function cultureStanceFromConfig(culture: CultureFile | undefined, agentId: string): readonly { readonly themeId: string; readonly stance: string }[] {
  return (culture?.stances[agentId] ?? []).flatMap(({ themeId, memory }) => {
    const stance = memory.trim().slice(0, 500);
    return stance === "" ? [] : [{ themeId, stance }];
  }).slice(0, 4);
}

export type CultureMemorySeed = {
  readonly id: string;
  readonly agentId: string;
  readonly kind: "common-ground" | "self-related";
  readonly content: string;
  readonly occurredAt: string;
  readonly createdAt: string;
};

/** Initialization-only Memory seeds. IDs are stable per agent, theme and kind,
 * so re-running initialization inserts only missing culture memories and never
 * overwrites acquired Memories. No Concern is seeded. */
export function cultureMemorySeeds(agentId: string, culture: CultureFile, at: Date): readonly CultureMemorySeed[] {
  if (culture.stances[agentId] === undefined) return [];
  const occurredAt = at.toISOString();
  const shared = culture.themes.slice(0, 3).map((theme) => ({
    id: `culture:${agentId}:theme:${theme.id}`,
    agentId,
    kind: "common-ground" as const,
    content: theme.sharedMemory,
    occurredAt,
    createdAt: occurredAt
  }));
  const stances = (culture.stances[agentId] ?? []).slice(0, 2).map((stance) => ({
    id: `culture:${agentId}:stance:${stance.kind}:${stance.themeId}`,
    agentId,
    kind: stance.kind,
    content: stance.memory,
    occurredAt,
    createdAt: occurredAt
  }));
  return [...shared, ...stances];
}

export async function seedCultureMemories(client: CultureClient, agentId: string, culture: CultureFile | undefined, at: Date): Promise<number> {
  if (culture === undefined) return 0;
  const seeds = cultureMemorySeeds(agentId, culture, at);
  if (seeds.length === 0) return 0;
  return seedInitialMemories(client, agentId, seeds.map((seed) => ({
    id: seed.id,
    kind: seed.kind,
    content: seed.content,
    occurredAt: new Date(seed.occurredAt)
  })));
}
