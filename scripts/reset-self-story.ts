/**
 * Resets `agent_states.self_story` to the configured initial Self.
 *
 * The seed is the same `initialSelfFromConfig` value used by initializeAgent:
 * `config/initial-self/<agent>.yaml` -> selfNarrative + selfContinuity.
 * Only self_story is changed. Identity, disposition, commitments, concerns,
 * memories and relationships are preserved.
 *
 * Dry run:
 *   node --env-file=.env --import tsx scripts/reset-self-story.ts
 * Apply:
 *   node --env-file=.env --import tsx scripts/reset-self-story.ts --apply
 */
import { readdir } from "node:fs/promises";
import { resolve } from "node:path";
import { Pool } from "pg";

import { loadInitialSelfFile } from "../src/config/initial-self.js";
import { initialSelfFromConfig } from "../src/domain/contracts.js";

async function main(): Promise<void> {
  const apply = process.argv.includes("--apply");
  const explicit = process.argv.findIndex((value) => value === "--config");
  const paths = explicit >= 0 && process.argv[explicit + 1] !== undefined
    ? [resolve(process.argv[explicit + 1] as string)]
    : (await readdir(resolve(process.cwd(), "config", "initial-self")))
      .filter((name) => name.endsWith(".yaml"))
      .sort()
      .map((name) => resolve(process.cwd(), "config", "initial-self", name));
  const url = process.env.POSTGRES_URL?.replace("postgresql+psycopg://", "postgresql://");
  if (url === undefined || url === "") throw new Error("POSTGRES_URL is required");
  const pool = new Pool({ connectionString: url });
  try {
    const targets: { readonly agentId: string; readonly seed: string; readonly current: string }[] = [];
    for (const path of paths) {
      const config = await loadInitialSelfFile(path);
      const seed = initialSelfFromConfig(config).values ?? "";
      const row = (await pool.query<{ self_story: string }>("SELECT self_story FROM app.agent_states WHERE agent_id=$1", [config.agent.id])).rows[0];
      if (row === undefined) throw new Error(`Agent state was not found: ${config.agent.id}`);
      targets.push({ agentId: config.agent.id, seed, current: row.self_story });
    }
    const changed = targets.filter(({ seed, current }) => seed !== current);
    process.stdout.write(`self_story targets: ${String(changed.length)} / ${String(targets.length)}\n`);
    for (const target of targets) process.stdout.write(`${target.agentId}\t${target.current.length} -> ${target.seed.length}\t${target.seed === target.current ? "unchanged" : "change"}\n`);
    if (!apply) { process.stdout.write("dry run\n"); return; }
    if (changed.length === 0) { process.stdout.write("no changes\n"); return; }
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      for (const target of changed) {
        await client.query("UPDATE app.agent_states SET self_story=$2,version=version+1,updated_at=now() WHERE agent_id=$1", [target.agentId, target.seed]);
      }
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
