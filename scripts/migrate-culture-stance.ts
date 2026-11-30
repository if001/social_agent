/**
 * Backfill `agent_states.culture_stance` from the reviewed migration payload.
 * Only empty stances are filled; reruns are idempotent and never overwrite an
 * Agent's existing stance.
 *
 * Dry run:
 *   node --env-file=.env --import tsx scripts/migrate-culture-stance.ts
 * Apply:
 *   node --env-file=.env --import tsx scripts/migrate-culture-stance.ts --apply
 */
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";

import { Client } from "pg";
import { z } from "zod";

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
  const client = new Client({ connectionString: url });
  await client.connect();
  try {
    let updated = 0;
    for (const [agentId, stances] of Object.entries(payload.agents)) {
      const current = (await client.query<{ culture_stance: unknown }>("SELECT culture_stance FROM app.agent_states WHERE agent_id=$1", [agentId])).rows[0];
      if (current === undefined) continue;
      const existing = Array.isArray(current.culture_stance) ? current.culture_stance : [];
      if (existing.length > 0) continue;
      if (!apply) { process.stdout.write(`${agentId}: would set ${String(stances.length)} stances\n`); continue; }
      const result = await client.query("UPDATE app.agent_states SET culture_stance=$1::jsonb, updated_at=now() WHERE agent_id=$2 AND (culture_stance IS NULL OR culture_stance='[]'::jsonb)", [JSON.stringify(stances), agentId]);
      updated += result.rowCount ?? 0;
      process.stdout.write(`${agentId}: set ${String(result.rowCount ?? 0)} stances\n`);
    }
    process.stdout.write(`${apply ? `updated ${String(updated)} agents` : "dry run"}\n`);
  } finally {
    await client.end();
  }
}

await main();
