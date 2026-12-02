/**
 * Generates a person-model seed for a Relationship from stored Memories.
 *
 * Dry run (prints the generated description):
 *   node --env-file=.env.ao --import tsx scripts/generate-relationship-seed.ts --agent shiro --subject user-main
 */
import { Pool } from "pg";
import { ChatOllama } from "@langchain/ollama";

const args = new Map<string, string>();
for (let index = 2; index < process.argv.length; index += 2) {
  const key = process.argv[index];
  const value = process.argv[index + 1];
  if (key?.startsWith("--") && value !== undefined) args.set(key.slice(2), value);
}
const agentId = args.get("agent");
const subjectId = args.get("subject") ?? "user-main";
if (agentId === undefined) throw new Error("--agent is required");
const url = process.env.POSTGRES_URL?.replace("postgresql+psycopg://", "postgresql://");
if (url === undefined || url === "") throw new Error("POSTGRES_URL is required");
const baseUrl = process.env.OLLAMA_BASE_URL;
const apiKey = process.env.OLLAMA_API_KEY;
const model = process.env.OLLAMA_CHAT_MODEL;
if (baseUrl === undefined || apiKey === undefined || model === undefined) throw new Error("OLLAMA_* is required");
const pool = new Pool({ connectionString: url });
try {
  const rows = (await pool.query<{ content: string; occurred_at: Date }>(`SELECT m.content,m.occurred_at FROM app.memories m JOIN app.memory_subjects s ON s.memory_id=m.id WHERE m.agent_id=$1 AND s.subject_id=$2 ORDER BY m.occurred_at DESC LIMIT 120`, [agentId, subjectId])).rows;
  if (rows.length === 0) throw new Error(`No Memories for ${agentId}/${subjectId}`);
  const memories = rows.map((row) => `- ${row.content}`).join("\n");
  const llm = new ChatOllama({ model, baseUrl, headers: { Authorization: `Bearer ${apiKey}` }, checkOrPullModel: false });
  const response = await llm.invoke([
    { role: "system", content: "あなたはAgentのRelationship Memory編集者です。以下のMemoryだけを根拠に、このAgentから見た相手の人物像を2〜4文・400文字以内の日本語で書く。価値観・関心、考え方、コミュニケーションの好み、信頼性・境界、現在の距離感だけを書く。約束・依頼・未完了Task、日付・期限・予定、個別Event、調査結果・作業ログ、Task名・ファイル名・channel名・実装名、現在のConcern、一時的なMood/Desire、Agent自身の行動計画は書かない。未確認は断定せず『〜と理解している』『〜のようだ』と留保する。人物像本文だけを返し、JSONや説明を付けない。" },
    { role: "user", content: memories }
  ]);
  const content = typeof response.content === "string" ? response.content : JSON.stringify(response.content);
  const description = content.trim().replace(/^```(?:text)?\s*|\s*```$/gu, "").trim();
  console.log(description);
  console.log(`\n[chars] ${String(description.length)}`);
} finally {
  await pool.end();
}
