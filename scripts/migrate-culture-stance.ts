/**
 * Adds culture Memory seeds and a missing cultureStance from the reviewed
 * migration payload. Startup no longer inserts culture data.
 *
 * Dry run:
 *   node --env-file=.env --import tsx scripts/migrate-culture-stance.ts
 * Apply:
 *   node --env-file=.env --import tsx scripts/migrate-culture-stance.ts --apply
 */
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";

import { eq } from "drizzle-orm";
import { Pool } from "pg";
import { z } from "zod";

import { loadCultureFile } from "../src/config/culture.js";
import { agentStates } from "../src/infrastructure/persistence/schema.js";
import { createRuntimeDatabase } from "../src/infrastructure/persistence/runtime-database.js";

import { cultureMigrationPlan, migrateCultureForAgent, missingCultureMemorySeeds } from "../src/operations/culture-migration.js";

const PayloadSchema = z.object({
  version: z.literal(1),
  familyId: z.string(),
  agents: z.record(z.string(), z.array(z.object({
    themeId: z.string().min(1).max(64),
    stance: z.string().min(1).max(500)
  }).strict()))
}).loose();

async function main(): Promise<void> {
  const apply = process.argv.includes("--apply");
  const url = process.env.POSTGRES_URL;
  if (url === undefined || url === "") throw new Error("POSTGRES_URL is required");
  const path = resolve("scripts", "data", "culture-stance-migration.json");
  const payload = PayloadSchema.parse(JSON.parse(await readFile(path, "utf8")));
  const culture = await loadCultureFile(resolve("config", "culture", `${payload.familyId}.yaml`));
  const at = new Date();
  const pool = new Pool({ connectionString: url });
  const database = createRuntimeDatabase(pool);
  try {
    let updated = 0;
    for (const { agentId, stances } of cultureMigrationPlan(payload.agents, culture)) {
      const current = (await database.db.select({ cultureStance: agentStates.cultureStance }).from(agentStates).where(eq(agentStates.agentId, agentId)))[0];
      if (current === undefined) continue;
      const existing = Array.isArray(current.cultureStance) ? current.cultureStance : [];
      const seeds = (await missingCultureMemorySeeds(database.db, agentId, culture, at)).length;
      if (!apply) {
        process.stdout.write(`${agentId}: would add ${String(seeds)} culture Memories and ${existing.length > 0 ? "preserve" : "set"} ${String(stances.length)} stances\n`);
        continue;
      }
      const result = await database.transaction((tx) => migrateCultureForAgent(tx, agentId, culture, stances, at));
      if (result.memorySeedCount > 0 || result.stanceUpdated) updated += 1;
      process.stdout.write(`${agentId}: ${String(result.memorySeedCount)} culture Memory seeds, stance ${result.stanceUpdated ? "set" : "preserved"}\n`);
    }
    process.stdout.write(`${apply ? `updated ${String(updated)} agents` : "dry run"}\n`);
  } finally {
    await pool.end();
  }
}

await main();
