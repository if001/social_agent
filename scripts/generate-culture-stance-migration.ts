/**
 * Generate a proposed `cultureStance` migration payload for existing agents.
 *
 * Read-only against Postgres. Uses the configured Ollama chat model to derive
 * an individual, first-person stance for each family culture theme from the
 * agent's persisted Self and current Concern. The output is a reviewable JSON
 * proposal; it does not alter the database.
 *
 * Run:
 *   node --env-file=.env --import tsx scripts/generate-culture-stance-migration.ts
 */
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";

import { ChatOllama } from "@langchain/ollama";
import { Client } from "pg";
import { parse } from "yaml";
import { z } from "zod";

const CultureFileSchema = z.object({
  version: z.literal(1),
  family: z.string(),
  themes: z.array(z.object({
    id: z.string(),
    label: z.string(),
    question: z.string(),
    stakes: z.string(),
    tones: z.array(z.string()),
    sharedMemory: z.string()
  })),
  rituals: z.array(z.object({ id: z.string(), name: z.string(), form: z.string() })),
  references: z.array(z.string()).optional(),
  stances: z.record(z.string(), z.array(z.object({
    themeId: z.string(),
    kind: z.string(),
    memory: z.string()
  })))
});

const StanceSchema = z.object({
  themeId: z.string().trim().min(1).max(64),
  stance: z.string().trim().min(1).max(500)
}).strict();
const ModelOutputSchema = z.object({
  stances: z.array(StanceSchema).min(1).max(4)
}).strict();

type CultureFile = z.infer<typeof CultureFileSchema>;
type ModelOutput = z.infer<typeof ModelOutputSchema>;

type AgentRow = {
  readonly id: string;
  readonly family_id: string;
  readonly identity: string;
  readonly disposition: string;
  readonly self_story: string;
  readonly commitments: unknown;
  readonly focus: string | null;
  readonly motive_kinds: unknown;
};

function parseJsonObject(text: string): unknown {
  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  if (start < 0 || end <= start) throw new Error("model output did not contain a JSON object");
  return JSON.parse(text.slice(start, end + 1));
}

function validateStances(output: ModelOutput, culture: CultureFile, agentId: string): ModelOutput {
  const allowed = new Set(culture.themes.map(({ id }) => id));
  const seen = new Set<string>();
  for (const stance of output.stances) {
    if (!allowed.has(stance.themeId)) throw new Error(`${agentId}: unknown themeId ${stance.themeId}`);
    if (seen.has(stance.themeId)) throw new Error(`${agentId}: duplicate themeId ${stance.themeId}`);
    seen.add(stance.themeId);
  }
  return output;
}

async function generateForAgent(
  model: ChatOllama,
  culture: CultureFile,
  row: AgentRow
): Promise<ModelOutput> {
  const existing = culture.stances[row.id] ?? [];
  const themes = culture.themes.map(({ id, label, question, stakes, tones, sharedMemory }) => ({
    id, label, question, stakes, tones, sharedMemory
  }));
  const system = [
    "あなたは社会エージェントの cultureStance migration データを作る。",
    "cultureStance は、family の共有文化テーマに対する個体の一人称の向きであり、Self の一部である。",
    "共有文化の説明や memory をそのままコピーせず、与えられた Self（identity / disposition / selfStory / commitments）と現在の Concern から、その個体固有の解釈を書く。",
    "新しい事実・経験・テーマを作らない。themeId は与えられた themes の id だけを使う。",
    "1〜3件。各 stance は一人称で、そのテーマに何を感じ、どう意味づけ、何を気にかけるかを 300 文字以内で書く。",
    "出力は次の形の JSON だけ: {\"stances\":[{\"themeId\":\"...\",\"stance\":\"...\"}]}"
  ].join("\n");
  const user = JSON.stringify({
    agentId: row.id,
    identity: row.identity,
    disposition: row.disposition,
    selfStory: row.self_story,
    commitments: row.commitments,
    activeConcern: row.focus === null ? null : { focus: row.focus, motiveKinds: row.motive_kinds },
    themes,
    existingConfigStance: existing.map(({ themeId, memory }) => ({ themeId, memory }))
  }, null, 2);

  const response = await model.invoke([
    { role: "system", content: system },
    { role: "user", content: user }
  ]);
  const text = typeof response.content === "string" ? response.content : JSON.stringify(response.content);
  const parsed = ModelOutputSchema.parse(parseJsonObject(text));
  return validateStances(parsed, culture, row.id);
}

async function main(): Promise<void> {
  const postgresUrl = process.env.POSTGRES_URL;
  const baseUrl = process.env.OLLAMA_BASE_URL;
  const apiKey = process.env.OLLAMA_API_KEY;
  const modelName = process.env.OLLAMA_CHAT_MODEL;
  if (postgresUrl === undefined || postgresUrl === "" || baseUrl === undefined || baseUrl === "" || apiKey === undefined || apiKey === "" || modelName === undefined || modelName === "") {
    throw new Error("POSTGRES_URL, OLLAMA_BASE_URL, OLLAMA_API_KEY and OLLAMA_CHAT_MODEL are required");
  }
  const familyId = "social-agents";
  const culturePath = resolve("config", "culture", `${familyId}.yaml`);
  const culture = CultureFileSchema.parse(parse(await readFile(culturePath, "utf8")));

  const database = new Client({ connectionString: postgresUrl });
  await database.connect();
  try {
    const rows = await database.query(
      `select a.id, a.family_id, a.identity,
              s.disposition, s.self_story, s.commitments,
              c.focus, c.motive_kinds
         from agents a
         join agent_states s on s.agent_id = a.id
         left join concerns c on c.agent_id = a.id and c.status = 'active'
        where a.family_id = $1
        order by a.id`,
      [familyId]
    );
    const targets = (rows.rows as AgentRow[]).filter((row) => culture.stances[row.id] !== undefined);
    if (targets.length === 0) throw new Error(`no agents with culture stances in family ${familyId}`);

    const model = new ChatOllama({
      model: modelName,
      baseUrl,
      headers: { Authorization: `Bearer ${apiKey}` },
      checkOrPullModel: false,
      temperature: 0.2
    });

    const agents: Record<string, ModelOutput["stances"]> = {};
    for (const row of targets) {
      process.stderr.write(`generating cultureStance for ${row.id}...\n`);
      agents[row.id] = (await generateForAgent(model, culture, row)).stances;
    }

    const output = {
      version: 1,
      familyId,
      generatedAt: new Date().toISOString(),
      model: modelName,
      source: "existing Self + active Concern + config/culture/social-agents.yaml",
      status: "proposed",
      agents
    };
    const outputPath = resolve("scripts", "data", "culture-stance-migration.json");
    await mkdir(resolve("scripts", "data"), { recursive: true });
    await writeFile(outputPath, `${JSON.stringify(output, null, 2)}\n`, "utf8");
    process.stdout.write(`${outputPath}\n`);
    process.stdout.write(`${JSON.stringify(output, null, 2)}\n`);
  } finally {
    await database.end();
  }
}

await main();
