import { and, asc, desc, eq, ilike, inArray, isNotNull, isNull, or, sql } from "drizzle-orm";

import type { EventRetrievalInput, RetrievedEvent, RetrievalInput, RetrievalService } from "../../application/ports.js";
import type { Observation, RetrievedItem } from "../../domain/contracts.js";
import type { AgentContextState, AgentContextToolRepository, AgentSelfState, ConcernDueFocus, ToolExecutionObservation } from "../tools/agent-context-tools.js";
import { PostgresRetrievalService } from "./postgres-retrieval-service.js";
import type { RuntimeDatabase } from "./runtime-database.js";
import { agents, agentRuns, agentStates, concerns, events, memories, selfChanges, toolExecutions } from "./schema.js";
import { ConcernRepository } from "./concern-repository.js";

function actor(observation: unknown): Observation["actor"] | undefined {
  if (typeof observation !== "object" || observation === null) return undefined;
  const actor = "actor" in observation ? observation.actor : undefined;
  if (typeof actor !== "object" || actor === null) return undefined;
  const id = "id" in actor ? actor.id : undefined;
  const type = "type" in actor ? actor.type : undefined;
  return typeof id === "string" && (type === "human" || type === "unknown" || type === "agent") ? { id, type } : undefined;
}

export class PostgresAgentContextToolRepository implements AgentContextToolRepository {
  private readonly eventRetrieval: PostgresRetrievalService;

  constructor(private readonly database: RuntimeDatabase, private readonly retrieval: RetrievalService = new PostgresRetrievalService(database.native)) {
    this.eventRetrieval = retrieval instanceof PostgresRetrievalService ? retrieval : new PostgresRetrievalService(database.native);
  }

  retrieve(input: RetrievalInput): Promise<readonly RetrievedItem[]> { return this.retrieval.retrieve(input); }
  retrieveEvents(input: EventRetrievalInput): Promise<readonly RetrievedEvent[]> { return this.eventRetrieval.retrieveEvents(input); }

  async loadState(agentId: string): Promise<AgentContextState | undefined> {
    const state = (await this.database.db.select({
      relationships: agentStates.relationships,
      mood: agentStates.moodVector
    }).from(agentStates).where(eq(agentStates.agentId, agentId)).limit(1))[0];
    return state === undefined ? undefined : { ...state, concerns: await new ConcernRepository(this.database.db).list(agentId) };
  }

  async findEventActor(agentId: string, eventId: string): Promise<Observation["actor"] | undefined> {
    const row = (await this.database.db.select({ observation: events.observation }).from(events).where(and(
      eq(events.id, eventId), eq(events.agentId, agentId)
    )).limit(1))[0];
    return actor(row?.observation);
  }

  async findRecentHumanActor(agentId: string, limit: number): Promise<Observation["actor"] | undefined> {
    const rows = await this.database.db.select({ observation: events.observation }).from(events)
      .where(eq(events.agentId, agentId))
      .orderBy(desc(events.occurredAt), desc(events.id)).limit(limit);
    return rows.map((row) => actor(row.observation)).find((value) => value?.type === "human");
  }

  async listRecentActionResults(agentId: string, actorIds: readonly string[], limit: number): Promise<readonly unknown[]> {
    if (actorIds.length === 0) return [];
    const rows = await this.database.db.select({ result: agentRuns.result }).from(agentRuns)
      .innerJoin(events, and(eq(events.id, agentRuns.eventId), eq(events.agentId, agentRuns.agentId)))
      .where(and(
        eq(agentRuns.agentId, agentId),
        sql`${events.observation} #>> '{actor,id}' IN (${sql.join(actorIds.map((actorId) => sql`${actorId}`), sql`, `)})`,
        isNotNull(agentRuns.finishedAt),
        isNull(agentRuns.failureReason)
      )).orderBy(desc(events.occurredAt), desc(events.id), desc(agentRuns.startedAt)).limit(limit);
    return rows.map((row) => row.result);
  }

  async listToolExecutions(agentId: string, eventId: string, limit: number): Promise<readonly ToolExecutionObservation[]> {
    return this.database.db.select({
      tool: toolExecutions.tool, result: toolExecutions.result,
      error: toolExecutions.error, finishedAt: toolExecutions.finishedAt
    }).from(toolExecutions).innerJoin(agentRuns, eq(agentRuns.id, toolExecutions.runId))
      .where(and(eq(agentRuns.eventId, eventId), eq(agentRuns.agentId, agentId)))
      .orderBy(asc(toolExecutions.finishedAt), asc(toolExecutions.id)).limit(limit);
  }

  async loadSelf(agentId: string): Promise<AgentSelfState | undefined> {
    const row = (await this.database.db.select({
      identity: agents.identity, disposition: agentStates.disposition,
      selfStory: agentStates.selfStory, commitments: agentStates.commitments,
      mood: agentStates.moodVector
    }).from(agents).innerJoin(agentStates, eq(agentStates.agentId, agents.id))
      .where(eq(agents.id, agentId)).limit(1))[0];
    return row;
  }

  async searchSelfChanges(agentId: string, query: string, limit: number): Promise<readonly { readonly changed: string; readonly preserved: string; readonly reason: string; readonly uncertainty: string; readonly occurredAt: string }[]> {
    const rows = await this.database.db.select({ changed: selfChanges.changed, preserved: selfChanges.preserved, reason: selfChanges.reason, uncertainty: selfChanges.uncertainty, occurredAt: selfChanges.occurredAt }).from(selfChanges).where(and(eq(selfChanges.agentId, agentId), or(ilike(selfChanges.changed, `%${query}%`), ilike(selfChanges.preserved, `%${query}%`), ilike(selfChanges.reason, `%${query}%`), ilike(selfChanges.uncertainty, `%${query}%`)))).orderBy(desc(selfChanges.occurredAt)).limit(Math.max(1, Math.min(limit, 8)));
    return rows.map((row) => ({ ...row, occurredAt: row.occurredAt.toISOString() }));
  }

  async loadPreviousDesire(agentId: string): Promise<{ readonly focus: string; readonly intention: string; readonly occurredAt: string; readonly fromDifferentConcern: boolean } | undefined> {
    const row = (await this.database.db.select({ result: agentRuns.result, occurredAt: events.occurredAt, activeConcernId: agentRuns.activeConcernId }).from(agentRuns).innerJoin(events, eq(events.id, agentRuns.eventId)).where(and(eq(agentRuns.agentId, agentId), isNotNull(agentRuns.finishedAt), isNull(agentRuns.failureReason))).orderBy(desc(agentRuns.startedAt)).limit(1))[0];
    if (row === undefined || typeof row.result !== "object" || row.result === null) return undefined;
    const output = "output" in row.result && typeof row.result.output === "object" && row.result.output !== null ? row.result.output as Record<string, unknown> : undefined;
    const desire = output?.desire;
    if (typeof desire !== "object" || desire === null) return undefined;
    const focus = "focus" in desire ? desire.focus : undefined; const intention = "intention" in desire ? desire.intention : undefined;
    const current = (await this.database.db.select({ id: concerns.id }).from(concerns).where(and(eq(concerns.agentId, agentId), eq(concerns.status, "active"), isNull(concerns.deletedAt))).limit(1))[0];
    const fromDifferentConcern = row.activeConcernId !== null && current !== undefined && row.activeConcernId !== current.id;
    return typeof focus === "string" && typeof intention === "string" ? { focus, intention, occurredAt: row.occurredAt.toISOString(), fromDifferentConcern } : undefined;
  }

  async loadConcernDueFocus(agentId: string, concernId: string, evidenceMemoryIds: readonly string[]): Promise<ConcernDueFocus | undefined> {
    const concern = (await this.database.db.select({ focus: concerns.focus, motiveKinds: concerns.motiveKinds }).from(concerns).where(and(
      eq(concerns.agentId, agentId), eq(concerns.id, concernId), eq(concerns.status, "active"), isNull(concerns.deletedAt)
    )).limit(1))[0];
    if (concern === undefined) return undefined;
    const sourceMemories = evidenceMemoryIds.length === 0 ? [] : await this.database.db.select({ content: memories.content, occurredAt: memories.occurredAt })
      .from(memories).where(and(eq(memories.agentId, agentId), inArray(memories.id, [...evidenceMemoryIds]))).orderBy(desc(memories.occurredAt)).limit(8);
    return { focus: concern.focus, motiveKinds: Array.isArray(concern.motiveKinds) ? concern.motiveKinds.filter((value): value is string => typeof value === "string") : [], sourceMemories };
  }
}
