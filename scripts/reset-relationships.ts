/**
 * Replaces agent_states.relationships with the configured initial Relationships.
 *
 * Peer Relationships come from config/initial-self/<agent>.yaml.
 * Only relationships are changed; Self, Concerns, Memories and Mood are preserved.
 *
 * Dry run:
 *   node --env-file=.env --import tsx scripts/reset-relationships.ts
 * Apply:
 *   node --env-file=.env --import tsx scripts/reset-relationships.ts --apply
 */
import { readdir } from "node:fs/promises";
import { resolve } from "node:path";
import { Pool } from "pg";

import { loadInitialSelfFile } from "../src/config/initial-self.js";

async function main(): Promise<void> {
  const apply = process.argv.includes("--apply");
  const paths = (await readdir(resolve(process.cwd(), "config", "initial-self")))
    .filter((name) => name.endsWith(".yaml")).sort().map((name) => resolve(process.cwd(), "config", "initial-self", name));
  const url = process.env.POSTGRES_URL?.replace("postgresql+psycopg://", "postgresql://");
  if (url === undefined || url === "") throw new Error("POSTGRES_URL is required");
  const pool = new Pool({ connectionString: url });
  try {
    const targets: { readonly agentId: string; readonly relationships: readonly { readonly subjectId: string; readonly description: string }[]; readonly current: unknown }[] = [];
    for (const path of paths) {
      const config = await loadInitialSelfFile(path);
      const row = (await pool.query<{ relationships: unknown }>("SELECT relationships FROM app.agent_states WHERE agent_id=$1", [config.agent.id])).rows[0];
      if (row === undefined) throw new Error(`Agent state was not found: ${config.agent.id}`);
      targets.push({ agentId: config.agent.id, relationships: config.initialState.relationships, current: row.relationships });
    }
    const changed = targets.filter(({ relationships, current }) => JSON.stringify(relationships) !== JSON.stringify(current));
    process.stdout.write(`relationship targets: ${String(changed.length)} / ${String(targets.length)}\n`);
    for (const target of targets) process.stdout.write(`${target.agentId}\t${Array.isArray(target.current) ? String(target.current.length) : "?"} -> ${String(target.relationships.length)}\t${JSON.stringify(target.relationships) === JSON.stringify(target.current) ? "unchanged" : "replace"}\n`);
    if (!apply) { process.stdout.write("dry run\n"); return; }
    if (changed.length === 0) { process.stdout.write("no changes\n"); return; }
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      for (const target of changed) await client.query("UPDATE app.agent_states SET relationships=$2::jsonb,version=version+1,updated_at=now() WHERE agent_id=$1", [target.agentId, JSON.stringify(target.relationships)]);
      await client.query("COMMIT");
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
    process.stdout.write(`applied ${String(changed.length)}\n`);
  } finally {
    await pool.end();
  }
}

await main();
