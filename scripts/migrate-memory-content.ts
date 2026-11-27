import { Pool } from "pg";

type Options = { readonly agentId?: string; readonly apply: boolean };

function options(args: readonly string[]): Options {
  let agentId: string | undefined;
  let apply = false;
  for (let index = 0; index < args.length; index += 1) {
    const value = args[index];
    if (value === "--") continue;
    if (value === "--agent-id") { agentId = args[index + 1]; index += 1; continue; }
    if (value === "--apply") { apply = true; continue; }
    throw new Error("Usage: pnpm memory:content:migrate [--agent-id <id>] [--apply]");
  }
  return { apply, ...(agentId === undefined ? {} : { agentId }) };
}

function mergedContent(content: string, importance: string | null): string {
  const note = importance?.trim() ?? "";
  if (note === "" || content.includes(note)) return content;
  return `${content.trim()}\n得たこと・今後の意味: ${note}`.slice(0, 16_000);
}

async function main(): Promise<void> {
  const input = options(process.argv.slice(2));
  const connectionString = (process.env.POSTGRES_URL ?? "").replace("postgresql+psycopg://", "postgresql://");
  if (connectionString === "") throw new Error("POSTGRES_URL is required");
  const pool = new Pool({ connectionString, options: "-c search_path=app,public,ext" });
  try {
    const rows = (await pool.query<{ id: string; agent_id: string; content: string; importance: string | null }>(
      `select id,agent_id,content,importance from app.memories
       where importance is not null and btrim(importance) <> ''
       ${input.agentId === undefined ? "" : "and agent_id=$1"}
       order by id`,
      input.agentId === undefined ? [] : [input.agentId]
    )).rows;
    const updates = rows.map((row) => ({ id: row.id, agentId: row.agent_id, content: mergedContent(row.content, row.importance), changed: mergedContent(row.content, row.importance) !== row.content }));
    if (input.apply) {
      for (const update of updates.filter(({ changed }) => changed)) {
        await pool.query(
          "update app.memories set content=$2,embedding=null,embedding_model=null,embedding_dimension=null,embedding_status='pending',embedding_error=null,embedding_last_attempt_at=null,updated_at=now() where id=$1",
          [update.id, update.content]
        );
      }
    }
    process.stdout.write(`${JSON.stringify({ apply: input.apply, inspected: rows.length, changed: updates.filter(({ changed }) => changed).length, ids: updates.filter(({ changed }) => changed).map(({ id }) => id) })}\n`);
  } finally {
    await pool.end();
  }
}

void main().catch((error: unknown) => { process.stderr.write(`${error instanceof Error ? error.message : "Memory content migration failed"}\n`); process.exitCode = 1; });
