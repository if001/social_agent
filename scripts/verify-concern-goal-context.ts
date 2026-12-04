/**
 * Read-only verification of Concern/Goal generation using one Agent's real data.
 * No Concern, Conversation or Message is written.
 *
 * node --env-file=.env.shiro --import tsx scripts/verify-concern-goal-context.ts
 */
import { Pool } from "pg";

import { ConcernRepository } from "../src/infrastructure/persistence/concern-repository.js";
import { PostgresConcernCreationRepository } from "../src/infrastructure/persistence/postgres-concern-creation.js";
import { PostgresObservationGateContext } from "../src/infrastructure/persistence/postgres-observation-gate-context.js";
import { createRuntimeDatabase } from "../src/infrastructure/persistence/runtime-database.js";
import { createOllamaConcernGenerator, createOllamaConcernPolicySelector } from "../src/infrastructure/agent/concern-create-model.js";
import { createOllamaConversationGoalModel } from "../src/infrastructure/agent/conversation-goal-model.js";
import { loadConfig } from "../src/config/config.js";
import { noopLogger } from "../src/observability/logger.js";

const agentId = process.env.BOT_ID;
if (agentId === undefined) throw new Error("BOT_ID is required");
const config = await loadConfig({ environmentFile: process.env.VERIFY_ENV_FILE ?? ".env.shiro" });
const pool = new Pool({ connectionString: config.database.url });
const database = createRuntimeDatabase(pool);
const logger = noopLogger;
const generator = createOllamaConcernGenerator(config.chat, logger);
const retrieval = { retrieve: async () => [] };
const goalModel = createOllamaConversationGoalModel(config.chat, logger, config.culture);
const signal = AbortSignal.timeout(300_000);
const output: { agentId: string; generatedAt: string; concerns: unknown[]; goals: unknown[] } = { agentId, generatedAt: new Date().toISOString(), concerns: [], goals: [] };
try {
  const concerns = new ConcernRepository(database.db);
  const parent = (await concerns.list(agentId)).find((concern) => concern.status === "active");
  const experience = (await pool.query<{ summary: string; facts: unknown }>("SELECT summary,facts FROM app.event_experiences WHERE agent_id=$1 ORDER BY occurred_at DESC LIMIT 1", [agentId])).rows[0];
  const memories = (await pool.query<{ content: string }>("SELECT content FROM app.memories WHERE agent_id=$1 ORDER BY occurred_at DESC LIMIT 8", [agentId])).rows;
  const event = (await pool.query<{ id: string; occurred_at: Date; observation: Record<string, unknown> }>("SELECT id,occurred_at,observation FROM app.events WHERE agent_id=$1 AND kind='message-received' ORDER BY occurred_at DESC LIMIT 1", [agentId])).rows[0];
  const content = typeof event?.observation.content === "object" && event.observation.content !== null ? event.observation.content as Record<string, unknown> : {};
  const observation = { summary: typeof event?.observation.summary === "string" ? event.observation.summary : "検証用Event", facts: [] as string[] };
  const creation = new PostgresConcernCreationRepository(database, { ...(config.culture === undefined ? {} : { culture: config.culture }), explorationDomains: config.explorationDomains });
  const cases: { readonly name: string; readonly policy: "independent" | "deepen" | "bridge" | "distant"; readonly trigger: "concern-formation" | "concern-due" | "post-event" | "reflection"; readonly parent?: boolean }[] = [
    { name: "independent / formation", policy: "independent", trigger: "concern-formation" },
    { name: "deepen / due", policy: "deepen", trigger: "concern-due", parent: true },
    { name: "bridge / due", policy: "bridge", trigger: "concern-due", parent: true },
    { name: "distant / due", policy: "distant", trigger: "concern-due", parent: true },
    { name: "independent / post-event", policy: "independent", trigger: "post-event" },
    { name: "deepen / reflection", policy: "deepen", trigger: "reflection", parent: true }
  ];
  for (const item of cases) {
    try {
      const input = { agentId, trigger: item.trigger, observation, ...(experience === undefined ? {} : { experience: { summary: experience.summary, facts: Array.isArray(experience.facts) ? experience.facts.filter((value): value is string => typeof value === "string") : [] } }), ...(item.trigger === "concern-formation" ? { contextMemories: memories.slice(0, 4) } : {}), now: new Date().toISOString() };
      const context = await creation.loadContext(agentId, input, item.parent ? parent : undefined);
      const candidate = await generator.generate({ ...context, agentId, trigger: item.trigger, ...(item.parent && parent !== undefined ? { parent } : {}), previousCloseReason: "stagnant", observation, ...(experience === undefined ? {} : { experience: { summary: experience.summary, facts: [] } }), policy: item.policy }, signal);
      output.concerns.push({ case: item.name, policy: item.policy, focus: candidate.focus, motiveKinds: candidate.motiveKinds, reason: candidate.reason, context: { parent: item.parent === true, memories: context.memories.length, candidates: context.explorationCandidateDetails?.length ?? 0, parentDetails: context.parentDetails === undefined ? "なし" : "あり" } });
    } catch (error) { output.concerns.push({ case: item.name, error: error instanceof Error ? error.message : String(error) }); }
  }
  const contextLoader = new PostgresObservationGateContext(database, retrieval);
  const goalEvents = (await pool.query<{ id: string; occurred_at: Date; observation: Record<string, unknown> }>("SELECT id,occurred_at,observation FROM app.events WHERE agent_id=$1 AND kind='message-received' ORDER BY occurred_at DESC LIMIT 3", [agentId])).rows;
  for (const row of goalEvents) {
    try {
      const eventContent = typeof row.observation.content === "object" && row.observation.content !== null ? row.observation.content as Record<string, unknown> : {};
      const domainEvent = { id: row.id, agentId, kind: "message-received" as const, occurredAt: row.occurred_at.toISOString(), payload: { ...eventContent, text: typeof eventContent.text === "string" ? eventContent.text : typeof row.observation.summary === "string" ? row.observation.summary : "検証用" } };
      const input = await contextLoader.load(domainEvent, signal);
      const goal = await goalModel.compose(input, "検証用のGoal作成", signal);
      output.goals.push({ eventId: row.id, senderKind: eventContent.senderKind, addressing: eventContent.addressing, input: { text: input.text, recentInteractions: input.recentInteractions, activeConcern: input.activeConcern, memories: input.memories.length }, goal });
    } catch (error) { output.goals.push({ eventId: row.id, error: error instanceof Error ? error.message : String(error) }); }
  }
  process.stdout.write(JSON.stringify(output, null, 2));
} finally { await pool.end(); }
