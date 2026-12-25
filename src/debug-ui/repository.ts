import type { QueryResultRow } from "pg";
import { computePersonKnowingProfile } from "../application/person-knowing-profile.js";
import { describePersonModel } from "../application/other-person-model.js";
import { PersonBasicFieldSchema, PersonBasicStatusSchema, PersonModelAspectRecordSchema, PersonModelViewSchema } from "../domain/contracts.js";
import type { RuntimeDatabase } from "../infrastructure/persistence/runtime-database.js";
import { concernLifecycleHealth } from "./concern-lifecycle-health.js";
import { personKnowingProfileView } from "./person-knowing-profile.js";

export type SqlQuery = <T extends QueryResultRow>(sql: string, values?: readonly unknown[]) => Promise<readonly T[]>;

export type AgentListItem = { readonly id: string; readonly familyId: string; readonly active: boolean; readonly stateUpdatedAt: Date | null };

export type AgentOverview = {
  readonly agent: Record<string, unknown>;
  readonly state: Record<string, unknown>;
  readonly scheduledTasks: readonly Record<string, unknown>[];
  readonly schedules: readonly Record<string, unknown>[];
  readonly reflections: readonly Record<string, unknown>[];
  readonly reflectionAttempts: readonly Record<string, unknown>[];
  readonly reflectionMemoryBatches: readonly Record<string, unknown>[];
  /** Runtime-owned evidence resolution audit.  This is intentionally an
   * audit projection, not model reasoning or prompt text. */
  readonly reflectionResolutions: readonly Record<string, unknown>[];
  readonly concernActivities: readonly Record<string, unknown>[];
  readonly concernReevaluationBatches: readonly Record<string, unknown>[];
  readonly concernLifecycle: Record<string, unknown>;
  readonly conversations: readonly Record<string, unknown>[];
  readonly conversationMessages: readonly Record<string, unknown>[];
  readonly conversationRouteDecisions: readonly Record<string, unknown>[];
  readonly personBasicKnowledge: readonly Record<string, unknown>[];
  readonly personKnowingProfiles: readonly Record<string, unknown>[];
  /** Current active/residual EmotionEpisodes persisted in state. */
  readonly emotionEpisodes: readonly Record<string, unknown>[];
};

export type RunListItem = {
  readonly id: string;
  readonly eventId: string;
  readonly eventKind: string;
  readonly internalKind: string | null;
  readonly eventSummary: unknown;
  readonly startedAt: Date;
  readonly finishedAt: Date | null;
  readonly failureReason: string | null;
  readonly result: unknown;
};

export type RunDetail = {
  readonly run: Record<string, unknown>;
  readonly stateChanges: readonly Record<string, unknown>[];
  readonly toolExecutions: readonly Record<string, unknown>[];
  readonly concernActivities: readonly Record<string, unknown>[];
};

export type EventListItem = {
  readonly id: string;
  /** Agent that owns and processes this Event. */
  readonly agentId: string;
  readonly kind: string;
  readonly internalKind: string | null;
  readonly observation: unknown;
  readonly source: string;
  readonly causationId: string | null;
  readonly correlationId: string | null;
  readonly status: string;
  readonly occurredAt: Date;
  readonly runId: string | null;
  readonly startedAt: Date | null;
  readonly finishedAt: Date | null;
  readonly failureReason: string | null;
  readonly result: unknown;
  readonly observationGate: Record<string, unknown> | null;
  readonly conversationStatus: string | null;
};

export type MetricsData = {
  readonly windowDays: number;
  readonly generatedAt: Date;
  /** Same aggregates for the preceding window of equal length. */
  readonly previous?: MetricValues;
  readonly concern: {
    readonly active: number;
    readonly total: number;
    readonly switches: number;
    readonly created: number;
    readonly deactivated: number;
    readonly medianLifetimeHours: number;
    readonly averageLifetimeHours: number;
    readonly averageFocusLength: number;
    readonly maxFocusLength: number;
    readonly closeReasons: readonly { readonly label: string; readonly value: number }[];
    readonly motiveKinds: readonly { readonly label: string; readonly value: number }[];
  };
  readonly conversation: {
    readonly total: number;
    readonly active: number;
    readonly inactive: number;
    readonly peer: number;
    readonly user: number;
    readonly other: number;
    readonly activePeer: number;
    readonly activeUser: number;
    readonly averageMessages: number;
    readonly averageTurns: number;
    readonly averageDurationMinutes: number;
    readonly duplicateActiveThreads: number;
    readonly noExternalActions: number;
  };
  readonly self: {
    readonly reflections: number;
    readonly completedReflections: number;
    readonly failedReflections: number;
    readonly selfChanges: number;
    readonly selfChangeTargets: readonly { readonly label: string; readonly value: number }[];
    readonly stateChanges: readonly { readonly label: string; readonly value: number }[];
  };
  readonly memory: {
    readonly total: number;
    readonly recent: number;
    readonly kinds: readonly { readonly label: string; readonly value: number }[];
    readonly perspectives: readonly { readonly label: string; readonly value: number }[];
  };
  readonly relationship: {
    readonly subjects: number;
    readonly changes: number;
  };
  readonly autonomy: {
    readonly events: readonly { readonly label: string; readonly value: number }[];
    readonly targets: readonly { readonly label: string; readonly value: number }[];
    readonly idle: number;
    readonly idleResponses: number;
    readonly gateDecisions: readonly { readonly label: string; readonly value: number }[];
    readonly engage: number;
    readonly ignore: number;
    readonly engageRespond: number;
    readonly engageNoAction: number;
    readonly scheduledTasks: readonly { readonly label: string; readonly value: number }[];
  };
};

export type MetricValues = Omit<MetricsData, "windowDays" | "generatedAt" | "previous">;

export type FindingKind = "event-failure" | "run-failure" | "processing" | "no-run" | "missing-snapshot" | "trace-gap" | "integration-failure" | "delivery-failure";

export type Finding = {
  readonly id: string;
  readonly kind: FindingKind;
  readonly title: string;
  readonly reason: string;
  readonly occurredAt: string | Date | null;
  readonly eventId?: string;
  readonly runId?: string;
  readonly status: string;
};

export type FindingsData = {
  readonly generatedAt: Date;
  readonly items: readonly Finding[];
};

export type EventTrace = {
  readonly event: Record<string, unknown>;
  readonly run: Record<string, unknown> | undefined;
  readonly stateChanges: readonly Record<string, unknown>[];
  readonly toolExecutions: readonly Record<string, unknown>[];
  readonly memoryMutations: readonly Record<string, unknown>[];
  readonly predictions: readonly Record<string, unknown>[];
  /** Immutable audit data, projected from prediction_records.output. */
  readonly predictionEvaluations: readonly Record<string, unknown>[];
  readonly g3Tasks: readonly Record<string, unknown>[];
  readonly experienceIntegrations: readonly Record<string, unknown>[];
  readonly scheduledTasks: readonly Record<string, unknown>[];
  readonly outbox: readonly Record<string, unknown>[];
  readonly derivedEvents: readonly Record<string, unknown>[];
  readonly concernActivities: readonly Record<string, unknown>[];
  readonly observationGate: Record<string, unknown> | undefined;
  readonly conversationRouteDecision: Record<string, unknown> | undefined;
  readonly relatedEvents: readonly Record<string, unknown>[];
};

function summaryText(observation: unknown): string {
  if (typeof observation !== "object" || observation === null) return "要約なし";
  const value = observation as Record<string, unknown>;
  if (typeof value.summary === "string" && value.summary.trim() !== "") return value.summary;
  const content = value.content;
  if (typeof content === "object" && content !== null) {
    const reason = (content as Record<string, unknown>).reason;
    if (typeof reason === "string" && reason.trim() !== "") return reason;
  }
  return "要約なし";
}

export class DebugUiRepository {
  constructor(private readonly query: SqlQuery) {}

  static fromDatabase(database: RuntimeDatabase): DebugUiRepository {
    // Debug projections intentionally use repository-owned SQL for JSON-path,
    // lateral latest-Run selection, and multi-ledger trace composition. The
    // UI entry point receives no pg client and cannot issue arbitrary queries.
    return new DebugUiRepository(async <T extends QueryResultRow>(statement: string, values: readonly unknown[] = []) => (await database.native.query<T>(statement, [...values])).rows);
  }

  async listAgents(): Promise<readonly AgentListItem[]> {
    return this.query<AgentListItem & QueryResultRow>(`SELECT a.id,a.family_id AS "familyId",a.active,s.updated_at AS "stateUpdatedAt"
      FROM agents a LEFT JOIN agent_states s ON s.agent_id=a.id ORDER BY a.id`);
  }

  async getOverview(agentId: string): Promise<AgentOverview | undefined> {
    const agents = await this.query<QueryResultRow>(`SELECT a.id,a.family_id AS "familyId",a.active,
      f.name AS "familyName"
      FROM agents a JOIN agent_families f ON f.id=a.family_id LEFT JOIN agent_states s ON s.agent_id=a.id WHERE a.id=$1`, [agentId]);
    const agent = agents[0];
    if (agent === undefined) return undefined;
    const [states, currentConcerns, scheduledTasks, schedules, reflections, rawReflectionAttempts, rawReflectionMemoryBatches, reflectionToolExecutions, reflectionResolutions, concernActivities, concernReevaluationBatches, conversationRouteDecisions, emotionEpisodes, conversations, conversationMessages, lifecycleTotals, dormantConcerns, similarConcerns] = await Promise.all([
      this.query<QueryResultRow>(`SELECT version,updated_at AS "updatedAt" FROM agent_states WHERE agent_id=$1`, [agentId]),
      this.query<QueryResultRow>(`SELECT id,focus,motive_kinds AS "motiveKinds",status,version,created_at AS "createdAt",updated_at AS "updatedAt" FROM concerns WHERE agent_id=$1 AND deleted_at IS NULL ORDER BY created_at,id`, [agentId]),
      this.query<QueryResultRow>(`SELECT id,execute_at AS "executeAt",instruction,status,attempt,source_event_id AS "sourceEventId",source_run_id AS "sourceRunId",execution_event_id AS "executionEventId",failure_reason AS "failureReason",updated_at AS "updatedAt" FROM scheduled_tasks WHERE agent_id=$1 ORDER BY execute_at DESC,id LIMIT 100`, [agentId]),
      this.query<QueryResultRow>(`SELECT id,kind,reason,next_due_at AS "nextDueAt",lease_until AS "leaseUntil",updated_at AS "updatedAt" FROM autonomous_schedules WHERE agent_id=$1 ORDER BY next_due_at,id LIMIT 100`, [agentId]),
      this.query<QueryResultRow>(`SELECT id,input_state_version AS "inputStateVersion",status,input,output,failure_reason AS "failureReason",completed_at AS "completedAt",created_at AS "createdAt",updated_at AS "updatedAt" FROM reflection_runs WHERE agent_id=$1 ORDER BY created_at DESC,id LIMIT 50`, [agentId]),
      this.query<QueryResultRow>(`SELECT a.id,a.reflection_id AS "reflectionId",a.target,a.status,a.input,a.output,a.failure_reason AS "failureReason",a.started_at AS "startedAt",a.completed_at AS "completedAt",a.updated_at AS "updatedAt" FROM reflection_attempts a JOIN reflection_runs r ON r.id=a.reflection_id WHERE r.agent_id=$1 ORDER BY a.updated_at DESC,a.id LIMIT 200`, [agentId]),
      this.query<QueryResultRow>(`SELECT b.id,b.reflection_id AS "reflectionId",b.batch_index AS "batchIndex",b.status,b.input,b.output,b.failure_reason AS "failureReason",b.started_at AS "startedAt",b.completed_at AS "completedAt",b.updated_at AS "updatedAt" FROM reflection_memory_batches b JOIN reflection_runs r ON r.id=b.reflection_id WHERE r.agent_id=$1 ORDER BY b.updated_at DESC,b.id LIMIT 200`, [agentId]),
      this.query<QueryResultRow>(`SELECT t.reflection_id AS "reflectionId",t.target,t.batch_index AS "batchIndex",t.anchor_memory_id AS "anchorMemoryId",t.execution_index AS "executionIndex",t.tool_call_id AS "toolCallId",t.tool,t.input,t.result,t.error,t.started_at AS "startedAt",t.finished_at AS "finishedAt" FROM reflection_tool_executions t JOIN reflection_runs r ON r.id=t.reflection_id WHERE r.agent_id=$1 ORDER BY t.created_at DESC,t.id DESC LIMIT 500`, [agentId]),
      this.query<QueryResultRow>(`SELECT x.id,x.reflection_id AS "reflectionId",x.target,x.batch_index AS "batchIndex",x.anchor_memory_id AS "anchorMemoryId",x.resolver_version AS "resolverVersion",x.query_summary AS "querySummary",x.candidate_count AS "candidateCount",x.selected_event_ids AS "selectedEventIds",x.rejected,x.score,x.temporal_decision AS "temporalDecision",x.outcome,x.created_at AS "createdAt" FROM reflection_resolutions x JOIN reflection_runs r ON r.id=x.reflection_id WHERE r.agent_id=$1 ORDER BY x.created_at DESC,x.id DESC LIMIT 200`, [agentId]),
      this.query<QueryResultRow>(`SELECT ca.concern_id AS "concernId",ca.kind,ca.reason,ca.direction,ca.previous_close_reason AS "previousCloseReason",ca.source_concern_id AS "sourceConcernId",ca.event_id AS "eventId",ca.run_id AS "runId",ca.reflection_id AS "reflectionId",ca.evidence_memory_ids AS "evidenceMemoryIds",ca.occurred_at AS "occurredAt",
        c.focus,c.motive_kinds AS "motiveKinds",c.status,source_concern.focus AS "sourceConcernFocus",
        CASE WHEN source_event.kind='internal' THEN source_event.observation#>>'{content,targetKind}' ELSE source_event.kind END AS "eventKind",
        source_event.observation->>'summary' AS "eventSummary"
        FROM concern_activities ca JOIN concerns c ON c.id=ca.concern_id
        LEFT JOIN concerns source_concern ON source_concern.id=ca.source_concern_id
        LEFT JOIN events source_event ON source_event.id=ca.event_id AND source_event.agent_id=c.agent_id
        WHERE c.agent_id=$1 ORDER BY ca.occurred_at DESC,ca.id DESC LIMIT 100`, [agentId]),
      this.query<QueryResultRow>(`SELECT b.id,b.status,b.impact_reason AS "impactReason",b.failure_reason AS "failureReason",b.next_due_at AS "nextDueAt",b.claimed_at AS "claimedAt",b.consumed_at AS "consumedAt",b.created_at AS "createdAt",b.updated_at AS "updatedAt",c.focus AS "focusConcern",COUNT(m.memory_id)::integer AS "memoryCount" FROM concern_reevaluation_batches b LEFT JOIN concerns c ON c.id=b.focus_concern_id LEFT JOIN concern_reevaluation_batch_memories m ON m.batch_id=b.id WHERE b.agent_id=$1 GROUP BY b.id,c.focus ORDER BY b.updated_at DESC,b.id DESC LIMIT 100`, [agentId]),
      this.query<QueryResultRow>(`SELECT event_id AS "eventId",decision,candidate_index AS "candidateIndex",peer_name AS "peerName",reason,model_calls AS "modelCalls",retrieval_count AS "retrievalCount",failure_reason AS "failureReason",created_at AS "createdAt" FROM conversation_route_decisions WHERE agent_id=$1 ORDER BY created_at DESC LIMIT 20`, [agentId]),
      this.query<QueryResultRow>(`SELECT id,emotion,target_kind AS "targetKind",target_label AS "targetLabel",target_id AS "targetId",cause_label AS "causeLabel",cause_event_id AS "causeEventId",source_kinds AS "sourceKinds",intensity,status,origin,resolved_at AS "resolvedAt",created_at AS "createdAt",updated_at AS "updatedAt" FROM emotion_episodes WHERE agent_id=$1 AND status IN ('active','residual') ORDER BY CASE status WHEN 'active' THEN 0 ELSE 1 END,intensity DESC,updated_at DESC,id LIMIT 100`, [agentId]),
      this.query<QueryResultRow>(`SELECT c.id,c.status,c.counterpart_subject_id AS "counterpart",c.response_turn_count AS "responseTurns",c.burst_turn_count AS "burstTurns",c.reply_cooldown_until AS "replyCooldownUntil",c.burst_cooldown_until AS "burstCooldownUntil",c.last_activity_at AS "lastActivityAt",c.started_event_id AS "startedEventId",c.last_event_id AS "lastEventId",c.created_at AS "createdAt",c.updated_at AS "updatedAt",COUNT(cm.message_id)::integer AS "messageCount" FROM conversations c LEFT JOIN conversation_messages cm ON cm.conversation_id=c.id WHERE c.agent_id=$1 GROUP BY c.id ORDER BY c.updated_at DESC,c.id DESC LIMIT 100`, [agentId]),
      this.query<QueryResultRow>(`WITH RECURSIVE seed_messages AS (
          SELECT cm.message_id,MAX(m.created_at) AS created_at
          FROM conversation_messages cm
          JOIN conversations c ON c.id=cm.conversation_id
          JOIN messages m ON m.message_id=cm.message_id
          WHERE c.agent_id=$1
          GROUP BY cm.message_id
          ORDER BY MAX(m.created_at) DESC,cm.message_id DESC
          LIMIT 500
        ), ancestors(message_id) AS (
          SELECT message_id FROM seed_messages
          UNION
          SELECT r.parent_message_id FROM ancestors thread JOIN message_relations r ON r.child_message_id=thread.message_id
        ), reply_thread(message_id) AS (
          SELECT message_id FROM ancestors
          UNION
          SELECT r.child_message_id FROM reply_thread thread JOIN message_relations r ON r.parent_message_id=thread.message_id
        )
        SELECT m.message_id AS "messageId",r.parent_message_id AS "parentMessageId",
        (r.parent_message_id IS NULL OR parent.message_id IS NOT NULL) AS "parentKnown",
        cm.conversation_id AS "conversationId",mp.correlation_id AS "correlationId",
        mp.event_id AS "eventId",mp.run_id AS "runId",run.event_id AS "sourceEventId",
        m.created_at AS "createdAt",mp.agent_id AS "processingAgent",
        m.sender_id AS "speakerId",COALESCE(e.observation->>'summary',run.result#>>'{output,action,content}','') AS text,
        c.status AS "conversationStatus",c.started_event_id AS "startedEventId",c.root_message_id AS "conversationRootMessageId"
        FROM (SELECT message_id FROM reply_thread LIMIT 500) tree
        JOIN messages m ON m.message_id=tree.message_id
        LEFT JOIN message_relations r ON r.child_message_id=m.message_id
        LEFT JOIN messages parent ON parent.message_id=r.parent_message_id
        LEFT JOIN conversation_messages cm ON cm.message_id=m.message_id AND cm.conversation_id IN (SELECT id FROM conversations WHERE agent_id=$1)
        LEFT JOIN conversations c ON c.id=cm.conversation_id AND c.agent_id=$1
        LEFT JOIN message_processing mp ON mp.message_id=m.message_id AND mp.agent_id=$1
        LEFT JOIN events e ON e.id=mp.event_id AND e.agent_id=mp.agent_id
        LEFT JOIN agent_runs run ON run.id=mp.run_id AND run.agent_id=mp.agent_id
        WHERE cm.conversation_id IS NOT NULL
        ORDER BY m.created_at DESC,m.message_id DESC LIMIT 500`, [agentId]),
      this.query<QueryResultRow>(`SELECT /* lifecycle activity totals */ COUNT(*) FILTER (WHERE ca.kind='created')::integer AS created,COUNT(*) FILTER (WHERE ca.kind='derived')::integer AS derived,COUNT(*) FILTER (WHERE ca.kind='focused')::integer AS focused,COUNT(*) FILTER (WHERE ca.kind='reviewed')::integer AS reviewed FROM concern_activities ca JOIN concerns c ON c.id=ca.concern_id WHERE c.agent_id=$1`, [agentId]),
      this.query<QueryResultRow>(`SELECT /* dormant active Concerns */ c.id,c.focus,c.motive_kinds AS "motiveKinds",c.created_at AS "createdAt",MAX(ca.occurred_at) FILTER (WHERE ca.kind IN ('focused','reviewed')) AS "lastMeaningfulAt",MAX(ca.occurred_at) AS "lastActivityAt" FROM concerns c LEFT JOIN concern_activities ca ON ca.concern_id=c.id WHERE c.agent_id=$1 AND c.deleted_at IS NULL AND c.status='active' GROUP BY c.id ORDER BY "lastMeaningfulAt" NULLS FIRST,c.created_at,c.id LIMIT 50`, [agentId]),
      this.query<QueryResultRow>(`SELECT /* embedding-neighbor Concern candidates */ a.id AS "leftConcernId",a.focus AS "leftFocus",b.id AS "rightConcernId",b.focus AS "rightFocus",1-(a.embedding <=> b.embedding) AS similarity FROM concerns a JOIN concerns b ON b.agent_id=a.agent_id AND b.id>a.id WHERE a.agent_id=$1 AND a.deleted_at IS NULL AND b.deleted_at IS NULL AND a.status='active' AND b.status='active' AND a.embedding IS NOT NULL AND b.embedding IS NOT NULL ORDER BY a.embedding <=> b.embedding,a.id,b.id LIMIT 20`, [agentId])
    ]);
    const reflectionAttempts = rawReflectionAttempts.map((attempt) => ({ ...attempt, toolExecutions: reflectionToolExecutions.filter((execution) => execution.reflectionId === attempt.reflectionId && execution.target === attempt.target) }));
    const reflectionMemoryBatches = rawReflectionMemoryBatches.map((batch) => ({ ...batch, toolExecutions: reflectionToolExecutions.filter((execution) => execution.reflectionId === batch.reflectionId && execution.target === "memory" && execution.batchIndex === batch.batchIndex) }));
    const lifecycle = concernLifecycleHealth(currentConcerns.map((concern) => ({ id: String(concern.id), status: typeof concern.status === "string" ? concern.status : "unknown" })), []);
    const personModelRows = await this.query<QueryResultRow>(`SELECT pm.id,pm.observer_agent_id AS "observerAgentId",pm.subject_id AS "subjectId",pm.version,pa.aspect,pa.summary,pa.updated_at AS "updatedAt",pa.source_kind AS "sourceKind",pa.evidence_memory_ids AS "evidenceMemoryIds",pa.evidence_event_ids AS "evidenceEventIds",pa.source_reflection_id AS "sourceReflectionId" FROM person_models pm LEFT JOIN person_model_aspects pa ON pa.person_model_id=pm.id WHERE pm.observer_agent_id=$1 ORDER BY pm.subject_id,pa.aspect`, [agentId]);
    const profileClusterRows = await this.query<QueryResultRow>(`SELECT subject_id AS "subjectId",size FROM person_topic_clusters WHERE observer_agent_id=$1`, [agentId]);
    const personBasicKnowledge = await this.query<QueryResultRow>(`SELECT p.subject_id AS "subjectId",p.field,p.status,p.value,p.evidence_memory_ids AS "evidenceMemoryIds",p.last_confirmed_at AS "lastConfirmedAt",p.updated_at AS "updatedAt",COALESCE(jsonb_agg(jsonb_build_object('id',m.id,'content',left(m.content,500),'occurredAt',m.occurred_at,'evidenceEventIds',m.evidence_event_ids)) FILTER (WHERE m.id IS NOT NULL),'[]'::jsonb) AS "evidenceMemories" FROM person_basic_knowledge p LEFT JOIN memories m ON m.agent_id=p.agent_id AND m.id = ANY(p.evidence_memory_ids) WHERE p.agent_id=$1 GROUP BY p.subject_id,p.field,p.status,p.value,p.evidence_memory_ids,p.last_confirmed_at,p.updated_at ORDER BY p.subject_id,p.field`, [agentId]);
    const profileSubjects = [...new Set([...personModelRows.map((row) => String(row.subjectId)), ...personBasicKnowledge.map((row) => String(row.subjectId)), ...profileClusterRows.map((row) => String(row.subjectId))])];
    const selfModelRows = personModelRows.filter((row) => String(row.subjectId) === agentId);
    const relationshipViews = [...new Set(personModelRows.map((row) => String(row.subjectId)).filter((subjectId) => subjectId !== agentId))].flatMap((subjectId) => {
      const aspects = personModelRows.filter((candidate) => String(candidate.subjectId) === subjectId).flatMap((candidate) => {
        const parsed = PersonModelAspectRecordSchema.safeParse({ aspect: candidate.aspect, summary: candidate.summary, updatedAt: candidate.updatedAt === null ? new Date(0).toISOString() : candidate.updatedAt instanceof Date ? candidate.updatedAt.toISOString() : String(candidate.updatedAt), ...(candidate.sourceKind === null ? {} : { sourceKind: candidate.sourceKind }), evidenceMemoryIds: Array.isArray(candidate.evidenceMemoryIds) ? candidate.evidenceMemoryIds : [], evidenceEventIds: Array.isArray(candidate.evidenceEventIds) ? candidate.evidenceEventIds : [], ...(candidate.sourceReflectionId === null ? {} : { sourceReflectionId: candidate.sourceReflectionId }) });
        return parsed.success ? [parsed.data] : [];
      });
      return aspects.length === 0 ? [] : [{ subjectId, description: describePersonModel({ aspects }), evidenceEventIds: [...new Set(aspects.flatMap(({ evidenceEventIds }) => evidenceEventIds))] }];
    });
    const selfAspects = Object.fromEntries(selfModelRows.map((row) => [String(row.aspect), String(row.summary)]));
    const selfProvenance = Object.fromEntries(selfModelRows.map((row) => [String(row.aspect), { sourceKind: row.sourceKind ?? null, sourceReflectionId: row.sourceReflectionId ?? null, evidenceEventIds: Array.isArray(row.evidenceEventIds) ? row.evidenceEventIds : [] }]));
    const agentWithSelf = { ...agent, character: selfAspects.character, values: selfAspects.values, communicationStyle: selfAspects.communicationStyle, boundaries: selfAspects.boundaries, selfProvenance };
    const personKnowingProfiles = profileSubjects.filter((subjectId) => subjectId !== agentId).map((subjectId) => {
      const modelRows = personModelRows.filter((row) => String(row.subjectId) === subjectId);
      const aspects = modelRows.flatMap((row) => {
        const parsed = PersonModelAspectRecordSchema.safeParse({ aspect: row.aspect, summary: row.summary, updatedAt: row.updatedAt === null ? new Date(0).toISOString() : row.updatedAt instanceof Date ? row.updatedAt.toISOString() : String(row.updatedAt), ...(row.sourceKind === null ? {} : { sourceKind: row.sourceKind }), evidenceMemoryIds: Array.isArray(row.evidenceMemoryIds) ? row.evidenceMemoryIds : [], evidenceEventIds: Array.isArray(row.evidenceEventIds) ? row.evidenceEventIds : [], ...(row.sourceReflectionId === null ? {} : { sourceReflectionId: row.sourceReflectionId }) });
        return parsed.success ? [parsed.data] : [];
      });
      const personModel = modelRows.length === 0 ? undefined : PersonModelViewSchema.parse({ id: String(modelRows[0]?.id), observerAgentId: String(agentId), subjectId, version: Number(modelRows[0]?.version ?? 0), aspects });
      const basicFields = personBasicKnowledge.filter((row) => String(row.subjectId) === subjectId).flatMap((row) => {
        const field = PersonBasicFieldSchema.safeParse(row.field); const status = PersonBasicStatusSchema.safeParse(row.status);
        return field.success && status.success ? [{ field: field.data, status: status.data }] : [];
      });
      const clusters = profileClusterRows.filter((row) => String(row.subjectId) === subjectId).map((row) => ({ size: Number(row.size) }));
      const computed = computePersonKnowingProfile({ subjectId, basicFields, clusters, ...(personModel === undefined ? {} : { personModel }) });
      return personKnowingProfileView(computed);
    });
    return { agent: agentWithSelf, conversationRouteDecisions, state: { ...(states[0] ?? {}), concerns: currentConcerns, relationships: relationshipViews }, scheduledTasks, schedules, reflections, reflectionAttempts, reflectionMemoryBatches, reflectionResolutions, concernActivities, concernReevaluationBatches, conversations, conversationMessages, personBasicKnowledge, personKnowingProfiles, emotionEpisodes, concernLifecycle: { current: lifecycle.current, activities: lifecycleTotals[0] ?? {}, dormant: dormantConcerns, similar: similarConcerns } };
  }

  async listRuns(agentId: string, limit = 30): Promise<readonly RunListItem[]> {
    const bounded = Math.min(Math.max(limit, 1), 100);
    return this.query<RunListItem & QueryResultRow>(`SELECT r.id,r.event_id AS "eventId",e.kind AS "eventKind",
      CASE WHEN e.kind='internal' THEN e.observation#>>'{content,targetKind}' ELSE NULL END AS "internalKind",e.observation AS "eventSummary",
      r.started_at AS "startedAt",r.finished_at AS "finishedAt",r.failure_reason AS "failureReason",r.result
      FROM agent_runs r JOIN events e ON e.id=r.event_id WHERE r.agent_id=$1 ORDER BY r.started_at DESC,r.id LIMIT $2`, [agentId, bounded]);
  }

  async listEvents(agentId: string, limit = 50): Promise<readonly EventListItem[]> {
    const bounded = Math.min(Math.max(limit, 1), 500);
    return this.query<EventListItem & QueryResultRow>(`SELECT e.id,e.agent_id AS "agentId",e.kind,
      CASE WHEN e.kind='internal' THEN e.observation#>>'{content,targetKind}' ELSE NULL END AS "internalKind",
      e.observation,e.source,e.causation_id AS "causationId",e.correlation_id AS "correlationId",CASE WHEN g.decision='ignore' THEN 'ignored' ELSE e.status END AS status,e.occurred_at AS "occurredAt",
      r.id AS "runId",r.started_at AS "startedAt",r.finished_at AS "finishedAt",r.failure_reason AS "failureReason",r.result,
      CASE WHEN g.event_id IS NULL THEN NULL ELSE jsonb_build_object('decision',g.decision,'reason',g.reason,'input',g.input,'modelCalls',g.model_calls,'retrievalCount',g.retrieval_count,'failureReason',g.failure_reason,'createdAt',g.created_at) END AS "observationGate",
      conv.status AS "conversationStatus"
      FROM events e LEFT JOIN LATERAL (
        SELECT id,started_at,finished_at,failure_reason,result FROM agent_runs
        WHERE event_id=e.id AND agent_id=e.agent_id ORDER BY started_at DESC,id DESC LIMIT 1
      ) r ON true LEFT JOIN observation_gate_decisions g ON g.event_id=e.id
      LEFT JOIN LATERAL (
        SELECT c.status FROM conversation_messages cm JOIN conversations c ON c.id=cm.conversation_id AND c.agent_id=e.agent_id JOIN message_processing mp ON mp.message_id=cm.message_id AND mp.agent_id=e.agent_id
        WHERE (mp.event_id=e.id OR (mp.correlation_id IS NOT NULL AND mp.correlation_id=e.correlation_id))
        ORDER BY c.updated_at DESC,c.id DESC LIMIT 1
      ) conv ON true
      WHERE e.agent_id=$1 AND e.kind<>'tool-result' ORDER BY e.occurred_at DESC,e.id DESC LIMIT $2`, [agentId, bounded]);
  }

  async getEventTrace(agentId: string, eventId: string): Promise<EventTrace | undefined> {
    const events = await this.query<QueryResultRow>(`SELECT id,agent_id AS "agentId",kind,observation,source,causation_id AS "causationId",correlation_id AS "correlationId",status,occurred_at AS "occurredAt",created_at AS "createdAt"
      FROM events WHERE agent_id=$1 AND id=$2`, [agentId, eventId]);
    const event = events[0];
    if (event === undefined) return undefined;
    const runs = await this.query<QueryResultRow>(`SELECT id,agent_id AS "agentId",event_id AS "eventId",input_state_version AS "inputStateVersion",input_snapshot AS "inputSnapshot",result,failure_reason AS "failureReason",started_at AS "startedAt",finished_at AS "finishedAt"
      FROM agent_runs WHERE agent_id=$1 AND event_id=$2 ORDER BY started_at DESC,id DESC LIMIT 1`, [agentId, eventId]);
    const run = runs[0]; const runId = typeof run?.id === "string" ? run.id : undefined;
    const observation = event.observation;
    const observationContent = typeof observation === "object" && observation !== null && typeof (observation as Record<string, unknown>).content === "object" && (observation as Record<string, unknown>).content !== null ? (observation as Record<string, unknown>).content as Record<string, unknown> : undefined;
    const memoryUpdateSourceKind = observationContent?.targetKind === "memory-update" && typeof observationContent.sourceKind === "string" ? observationContent.sourceKind : undefined;
    const memoryUpdateSourceId = observationContent?.targetKind === "memory-update" && typeof observationContent.sourceId === "string" ? observationContent.sourceId : undefined;
    const [stateChanges, toolExecutions, memoryMutations, predictions, g3Tasks, experienceIntegrations, scheduledTasks, outbox, derivedEvents, concernActivities, gates, routeDecisions] = await Promise.all([
      runId === undefined ? Promise.resolve([]) : this.query<QueryResultRow>(`SELECT id,target,operation,before,after,evidence_ids AS "evidenceIds",created_at AS "createdAt" FROM state_changes WHERE run_id=$1 ORDER BY created_at,id`, [runId]),
      runId === undefined ? Promise.resolve([]) : this.query<QueryResultRow>(`SELECT id,tool_call_id AS "toolCallId",tool AS "name",input,result,error,error IS NULL AS ok,started_at AS "startedAt",finished_at AS "finishedAt" FROM tool_executions WHERE run_id=$1 ORDER BY started_at,id`, [runId]),
      this.query<QueryResultRow>(`SELECT id,memory_id AS "memoryId",operation,candidate_memory_id AS "candidateMemoryId",intent_index AS "intentIndex",status,failure_reason AS "failureReason",created_at AS "createdAt" FROM memory_mutations WHERE agent_id=$1 AND (source_event_id=$2 OR ($3::text IS NOT NULL AND source_kind=$3 AND source_id=$4)) ORDER BY created_at,id`, [agentId, eventId, memoryUpdateSourceKind ?? null, memoryUpdateSourceId ?? null]),
      this.query<QueryResultRow>(`SELECT p.id,p.source_run_id AS "sourceRunId",p.output,p.created_at AS "createdAt" FROM prediction_records p LEFT JOIN agent_runs r ON r.id=p.source_run_id LEFT JOIN events e ON e.id=r.event_id WHERE COALESCE(e.agent_id,p.agent_id)=$1 AND COALESCE(e.id,p.source_event_id)=$2 ORDER BY p.created_at,p.id`, [agentId, eventId]),
      this.query<QueryResultRow>(`SELECT id,source_prediction_id AS "sourcePredictionId",status,input,output,failure_reason AS "failureReason",created_at AS "createdAt",completed_at AS "completedAt" FROM g3_tasks WHERE agent_id=$1 AND source_event_id=$2 ORDER BY created_at,id`, [agentId, eventId]),
      this.query<QueryResultRow>(`SELECT i.id,i.status,i.output,i.applied,i.failure_reason AS "failureReason",i.created_at AS "createdAt",i.completed_at AS "completedAt" FROM experience_integrations i JOIN agent_runs r ON r.id=i.source_run_id WHERE r.agent_id=$1 AND r.event_id=$2 ORDER BY i.created_at,i.id`, [agentId, eventId]),
      runId === undefined ? Promise.resolve([]) : this.query<QueryResultRow>(`SELECT id,execute_at AS "executeAt",instruction,status,attempt,execution_event_id AS "executionEventId",failure_reason AS "failureReason",updated_at AS "updatedAt" FROM scheduled_tasks WHERE agent_id=$1 AND source_run_id=$2 ORDER BY execute_at,id`, [agentId, runId]),
      runId === undefined ? Promise.resolve([]) : this.query<QueryResultRow>(`SELECT id,status,attempt,available_at AS "availableAt",sent_at AS "sentAt",envelope FROM outbox_messages WHERE agent_id=$1 AND envelope#>>'{payload,action,id}'=$2 ORDER BY created_at,id`, [agentId, runId]),
      this.query<QueryResultRow>(`SELECT e.id,e.kind,e.status,e.source,e.observation,e.causation_id AS "causationId",e.correlation_id AS "correlationId",e.occurred_at AS "occurredAt",r.id AS "runId",r.failure_reason AS "failureReason"
        FROM events e LEFT JOIN LATERAL (SELECT id,failure_reason FROM agent_runs WHERE event_id=e.id AND agent_id=e.agent_id ORDER BY started_at DESC,id DESC LIMIT 1) r ON true
        WHERE e.agent_id=$1 AND e.kind<>'tool-result' AND (e.causation_id=$2 OR ($3::text IS NOT NULL AND e.causation_id=$3)) ORDER BY e.occurred_at,e.id`, [agentId, eventId, runId ?? null]),
      this.query<QueryResultRow>(`SELECT ca.concern_id AS "concernId",ca.kind,ca.reason,ca.direction,ca.previous_close_reason AS "previousCloseReason",ca.source_concern_id AS "sourceConcernId",ca.event_id AS "eventId",ca.run_id AS "runId",ca.reflection_id AS "reflectionId",ca.evidence_memory_ids AS "evidenceMemoryIds",ca.occurred_at AS "occurredAt",
        c.focus,c.motive_kinds AS "motiveKinds",c.status,source_concern.focus AS "sourceConcernFocus",
        CASE WHEN source_event.kind='internal' THEN source_event.observation#>>'{content,targetKind}' ELSE source_event.kind END AS "eventKind",
        source_event.observation->>'summary' AS "eventSummary"
        FROM concern_activities ca JOIN concerns c ON c.id=ca.concern_id
        LEFT JOIN concerns source_concern ON source_concern.id=ca.source_concern_id
        LEFT JOIN events source_event ON source_event.id=ca.event_id AND source_event.agent_id=c.agent_id
        WHERE c.agent_id=$1 AND (ca.event_id=$2 OR ($3::text IS NOT NULL AND ca.run_id=$3)) ORDER BY ca.occurred_at,ca.id`, [agentId, eventId, runId ?? null]),
      this.query<QueryResultRow>(`SELECT decision,reason,input,model_calls AS "modelCalls",retrieval_count AS "retrievalCount",failure_reason AS "failureReason",created_at AS "createdAt" FROM observation_gate_decisions WHERE event_id=$1`, [eventId]),
      this.query<QueryResultRow>(`SELECT decision,candidate_index AS "candidateIndex",peer_name AS "peerName",reason,model_calls AS "modelCalls",retrieval_count AS "retrievalCount",failure_reason AS "failureReason",created_at AS "createdAt" FROM conversation_route_decisions WHERE event_id=$1`, [eventId])
    ]);
    const observationGate = gates[0] as Record<string, unknown> | undefined;
    const conversationRouteDecision = routeDecisions[0] as Record<string, unknown> | undefined;
    const eventCausationId = typeof event.causationId === "string" ? event.causationId : null;
    const eventCorrelationId = typeof event.correlationId === "string" ? event.correlationId : null;
    const relatedRows = await this.query<QueryResultRow>(`WITH current_conversations AS (
      SELECT DISTINCT cm.conversation_id
      FROM message_processing mp JOIN conversation_messages cm ON cm.message_id=mp.message_id
      JOIN conversations conv ON conv.id=cm.conversation_id AND conv.agent_id=$1
      WHERE mp.agent_id=$1 AND (mp.event_id=$3 OR ($5::text IS NOT NULL AND mp.correlation_id=$5))
    ), candidates AS (
      SELECT e.id,e.kind,e.status,e.observation,e.occurred_at AS "occurredAt",e.causation_id AS "causationId",e.correlation_id AS "correlationId",'cause' AS relation
      FROM events e WHERE e.agent_id=$1 AND e.kind<>'tool-result' AND e.id=$2
      UNION ALL
      SELECT e.id,e.kind,e.status,e.observation,e.occurred_at AS "occurredAt",e.causation_id AS "causationId",e.correlation_id AS "correlationId",'derived' AS relation
      FROM events e WHERE e.agent_id=$1 AND e.kind<>'tool-result' AND (e.causation_id=$3 OR ($4::text IS NOT NULL AND e.causation_id=$4))
      UNION ALL
      SELECT e.id,e.kind,e.status,e.observation,e.occurred_at AS "occurredAt",e.causation_id AS "causationId",e.correlation_id AS "correlationId",'same-correlation' AS relation
      FROM events e WHERE e.agent_id=$1 AND e.kind<>'tool-result' AND $5::text IS NOT NULL AND e.correlation_id=$5 AND e.id<>$3
      UNION ALL
      SELECT e.id,e.kind,e.status,e.observation,e.occurred_at AS "occurredAt",e.causation_id AS "causationId",e.correlation_id AS "correlationId",'same-conversation' AS relation
      FROM events e JOIN message_processing mp ON mp.event_id=e.id AND mp.agent_id=$1
      WHERE e.agent_id=$1 AND e.kind<>'tool-result' AND e.id<>$3
        AND mp.message_id IN (SELECT cm.message_id FROM conversation_messages cm JOIN conversations conv ON conv.id=cm.conversation_id AND conv.agent_id=$1 WHERE cm.conversation_id IN (SELECT conversation_id FROM current_conversations))
    )
    SELECT id,kind,status,observation,relation,"occurredAt","causationId","correlationId"
    FROM candidates ORDER BY "occurredAt" DESC,id DESC,relation`, [agentId, eventCausationId, eventId, runId ?? null, eventCorrelationId]);
    const seenRelated = new Set<string>([eventId]);
    const relatedEvents: Record<string, unknown>[] = [];
    for (const row of relatedRows) {
      const relatedId = typeof row.id === "string" ? row.id : undefined;
      if (relatedId === undefined || seenRelated.has(relatedId)) continue;
      seenRelated.add(relatedId);
      relatedEvents.push(row as Record<string, unknown>);
    }
    const predictionEvaluations = predictions.flatMap((prediction) => { const output: unknown = prediction.output; return typeof output === "object" && output !== null && Array.isArray((output as Record<string, unknown>).predictionEvaluations) ? (output as Record<string, unknown>).predictionEvaluations as Record<string, unknown>[] : []; });
    return { event: observationGate === undefined ? event : { ...event, observationGate }, run, stateChanges, toolExecutions, memoryMutations, predictions, predictionEvaluations, g3Tasks, experienceIntegrations, scheduledTasks, outbox, derivedEvents, concernActivities, observationGate, conversationRouteDecision, relatedEvents };
  }

  async getRun(agentId: string, runId: string): Promise<RunDetail | undefined> {
    const runs = await this.query<QueryResultRow>(`SELECT r.id,r.agent_id AS "agentId",r.event_id AS "eventId",r.input_state_version AS "inputStateVersion",r.input_snapshot AS "inputSnapshot",
      r.result,r.failure_reason AS "failureReason",r.started_at AS "startedAt",r.finished_at AS "finishedAt",
      e.kind AS "eventKind",e.observation,e.source,e.correlation_id AS "correlationId",e.causation_id AS "causationId",e.status AS "eventStatus",e.occurred_at AS "occurredAt"
      FROM agent_runs r JOIN events e ON e.id=r.event_id WHERE r.agent_id=$1 AND r.id=$2`, [agentId, runId]);
    const run = runs[0];
    if (run === undefined) return undefined;
    const [stateChanges, toolExecutions, concernActivities] = await Promise.all([
      this.query<QueryResultRow>(`SELECT id,target,operation,before,after,evidence_ids AS "evidenceIds",created_at AS "createdAt" FROM state_changes WHERE run_id=$1 ORDER BY created_at,id`, [runId]),
      this.query<QueryResultRow>(`SELECT id,tool_call_id AS "toolCallId",tool AS "name",input,result,error,error IS NULL AS ok,started_at AS "startedAt",finished_at AS "finishedAt" FROM tool_executions WHERE run_id=$1 ORDER BY started_at,id`, [runId]),
      this.query<QueryResultRow>(`SELECT ca.concern_id AS "concernId",ca.kind,ca.reason,ca.direction,ca.previous_close_reason AS "previousCloseReason",ca.source_concern_id AS "sourceConcernId",ca.event_id AS "eventId",ca.run_id AS "runId",ca.reflection_id AS "reflectionId",ca.evidence_memory_ids AS "evidenceMemoryIds",ca.occurred_at AS "occurredAt",
        c.focus,c.motive_kinds AS "motiveKinds",c.status,source_concern.focus AS "sourceConcernFocus",
        CASE WHEN source_event.kind='internal' THEN source_event.observation#>>'{content,targetKind}' ELSE source_event.kind END AS "eventKind",
        source_event.observation->>'summary' AS "eventSummary"
        FROM concern_activities ca JOIN concerns c ON c.id=ca.concern_id
        LEFT JOIN concerns source_concern ON source_concern.id=ca.source_concern_id
        LEFT JOIN events source_event ON source_event.id=ca.event_id AND source_event.agent_id=c.agent_id
        WHERE c.agent_id=$1 AND ca.run_id=$2 ORDER BY ca.occurred_at,ca.id`, [agentId, runId])
    ]);
    return { run, stateChanges, toolExecutions, concernActivities };
  }

  async listMemories(agentId: string, limit = 50): Promise<readonly Record<string, unknown>[]> {
    const bounded = Math.min(Math.max(limit, 1), 100);
    return this.query<QueryResultRow>(`SELECT id,kind,content,perspective,evidence_event_ids AS "evidenceEventIds",occurred_at AS "occurredAt",created_at AS "createdAt"
      FROM memories WHERE agent_id=$1 ORDER BY occurred_at DESC,id LIMIT $2`, [agentId, bounded]);
  }

  async listPredictions(agentId: string, limit = 50): Promise<readonly Record<string, unknown>[]> {
    const bounded = Math.min(Math.max(limit, 1), 100);
    return this.query<QueryResultRow>(`SELECT p.id,COALESCE(e.id,p.source_event_id) AS "sourceEventId",p.source_run_id AS "sourceRunId",p.output,p.created_at AS "createdAt" FROM prediction_records p LEFT JOIN agent_runs r ON r.id=p.source_run_id LEFT JOIN events e ON e.id=r.event_id WHERE COALESCE(e.agent_id,p.agent_id)=$1 ORDER BY p.created_at DESC,p.id LIMIT $2`, [agentId, bounded]);
  }

  async listMemoryUpdates(agentId: string, limit = 50): Promise<readonly Record<string, unknown>[]> {
    const bounded = Math.min(Math.max(limit, 1), 100);
    return this.query<QueryResultRow>(`SELECT id,memory_id AS "memoryId",operation,candidate_memory_id AS "candidateMemoryId",candidate_memory_ids AS "candidateMemoryIds",source_event_id AS "sourceEventId",source_run_id AS "sourceRunId",source_kind AS "sourceKind",source_id AS "sourceId",intent_index AS "intentIndex",attempt,evidence_event_ids AS "evidenceEventIds",evidence_memory_ids AS "evidenceMemoryIds",status,failure_reason AS "failureReason",idempotency_key AS "idempotencyKey",applied_at AS "appliedAt",created_at AS "createdAt" FROM memory_mutations WHERE agent_id=$1 ORDER BY created_at DESC,id LIMIT $2`, [agentId, bounded]);
  }

  /** Operations whose source Event is not present in the Event ledger. */
  async listTraceGaps(agentId: string, limit = 50): Promise<readonly Record<string, unknown>[]> {
    const bounded = Math.min(Math.max(limit, 1), 100);
    return this.query<QueryResultRow>(`SELECT m.id,m.operation,m.memory_id AS "memoryId",m.source_event_id AS "sourceEventId",m.intent_index AS "intentIndex",m.created_at AS "createdAt"
      FROM memory_mutations m LEFT JOIN events e ON e.id=m.source_event_id AND e.agent_id=m.agent_id
      WHERE m.agent_id=$1 AND m.source_event_id IS NOT NULL AND e.id IS NULL
      ORDER BY m.created_at DESC,m.id LIMIT $2`, [agentId, bounded]);
  }

  async listBackgroundExperiences(agentId: string, limit = 50): Promise<readonly Record<string, unknown>[]> {
    const bounded = Math.min(Math.max(limit, 1), 100);
    return this.query<QueryResultRow>(`SELECT id,phase,place,participants,relationship,action,feeling,outcome,lesson,importance,tags,embedding_status AS "embeddingStatus",occurred_at AS "occurredAt" FROM background_experiences WHERE agent_id=$1 ORDER BY occurred_at DESC,id LIMIT $2`, [agentId, bounded]);
  }

  async listG3Tasks(agentId: string, limit = 50): Promise<readonly Record<string, unknown>[]> {
    const bounded = Math.min(Math.max(limit, 1), 100);
    return this.query<QueryResultRow>(`SELECT id,source_prediction_id AS "sourcePredictionId",source_event_id AS "sourceEventId",source_run_id AS "sourceRunId",status,attempt,deadline_at AS "deadlineAt",lease_until AS "leaseUntil",input,output,failure_reason AS "failureReason",created_at AS "createdAt",completed_at AS "completedAt" FROM g3_tasks WHERE agent_id=$1 ORDER BY created_at DESC,id LIMIT $2`, [agentId, bounded]);
  }

  /** Read-only list of things an operator should inspect now. */
  async getFindings(agentId: string, limit = 100): Promise<FindingsData> {
    const bounded = Math.min(Math.max(limit, 1), 100);
    const [events, traceGaps, missingSnapshots, integrationFailures, deliveryFailures] = await Promise.all([
      this.listEvents(agentId, 500),
      this.listTraceGaps(agentId, bounded),
      this.query<QueryResultRow>(`SELECT r.id AS "runId",r.event_id AS "eventId",r.started_at AS "occurredAt",r.finished_at AS "finishedAt",e.kind AS "eventKind",e.observation
        FROM agent_runs r JOIN events e ON e.id=r.event_id AND e.agent_id=r.agent_id
        WHERE r.agent_id=$1 AND r.input_snapshot IS NULL AND r.finished_at IS NOT NULL
        ORDER BY r.started_at DESC,r.id DESC LIMIT $2`, [agentId, bounded]),
      this.query<QueryResultRow>(`SELECT i.id,i.status,i.failure_reason AS "failureReason",i.created_at AS "occurredAt",r.event_id AS "eventId",r.id AS "runId"
        FROM experience_integrations i JOIN agent_runs r ON r.id=i.source_run_id
        WHERE r.agent_id=$1 AND (i.status='failed' OR i.failure_reason IS NOT NULL)
        ORDER BY i.created_at DESC,i.id DESC LIMIT $2`, [agentId, bounded]),
      this.query<QueryResultRow>(`SELECT o.id,o.status,o.attempt,o.created_at AS "occurredAt",r.event_id AS "eventId",r.id AS "runId"
        FROM outbox_messages o LEFT JOIN agent_runs r ON r.id=o.envelope#>>'{payload,action,id}'
        WHERE o.agent_id=$1 AND (o.status='failed' OR (o.status<>'sent' AND o.attempt>0))
        ORDER BY o.created_at DESC,o.id DESC LIMIT $2`, [agentId, bounded])
    ]);
    const findings: Finding[] = [];
    for (const event of events) {
      const occurredAt = event.occurredAt;
      const summary = summaryText(event.observation);
      const nonCoreTarget = ["memory-update", "reflection", "person-review"].includes(event.internalKind ?? "");
      if (event.failureReason !== null) {
        findings.push({ id: `run-failure:${event.runId ?? event.id}`, kind: "run-failure", title: "Run失敗", reason: event.failureReason, occurredAt, eventId: event.id, ...(event.runId === null ? {} : { runId: event.runId }), status: "failed" });
      } else if (event.status === "failed") {
        findings.push({ id: `event-failure:${event.id}`, kind: "event-failure", title: "Event失敗", reason: summary, occurredAt, eventId: event.id, status: event.status });
      }
      if (event.status === "processing") {
        findings.push({ id: `processing:${event.id}`, kind: "processing", title: "処理中Event", reason: summary, occurredAt, eventId: event.id, status: event.status });
      }
      if (event.runId === null && event.status !== "ignored" && !nonCoreTarget) {
        findings.push({ id: `no-run:${event.id}`, kind: "no-run", title: "Runなし", reason: summary, occurredAt, eventId: event.id, status: event.status });
      }
    }
    for (const row of missingSnapshots) {
      findings.push({ id: `missing-snapshot:${String(row.runId)}`, kind: "missing-snapshot", title: "保存断面なし", reason: summaryText(row.observation), occurredAt: row.occurredAt as Date, eventId: String(row.eventId), runId: String(row.runId), status: "missing inputSnapshot" });
    }
    for (const row of traceGaps) {
      findings.push({ id: `trace-gap:${String(row.id)}`, kind: "trace-gap", title: "trace gap", reason: `${String(row.operation)} / memory ${typeof row.memoryId === "string" ? row.memoryId : "—"}`, occurredAt: row.createdAt as Date, status: "source Eventなし" });
    }
    for (const row of integrationFailures) {
      findings.push({ id: `integration-failure:${String(row.id)}`, kind: "integration-failure", title: "Experience Integration失敗", reason: String(row.failureReason ?? "Experience Integration failed"), occurredAt: row.occurredAt as Date, eventId: String(row.eventId), runId: String(row.runId), status: String(row.status) });
    }
    for (const row of deliveryFailures) {
      findings.push({ id: `delivery-failure:${String(row.id)}`, kind: "delivery-failure", title: "配送失敗", reason: `配送 ${String(row.status)} / attempt ${String(row.attempt)}`, occurredAt: row.occurredAt as Date, ...(row.eventId === null || row.eventId === undefined ? {} : { eventId: String(row.eventId) }), ...(row.runId === null || row.runId === undefined ? {} : { runId: String(row.runId) }), status: String(row.status) });
    }
    const time = (value: Finding["occurredAt"]): number => value instanceof Date ? value.getTime() : typeof value === "string" ? Date.parse(value) : 0;
    findings.sort((left, right) => time(right.occurredAt) - time(left.occurredAt) || left.id.localeCompare(right.id));
    return { generatedAt: new Date(), items: findings.slice(0, bounded) };
  }

  /** Read-only, period-bounded SQL metrics for the Debug UI. */
  async getMetrics(agentId: string, days = 30): Promise<MetricsData | undefined> {
    const windowDays = Math.min(Math.max(Math.trunc(days), 1), 365);
    const current = await this.getMetricsWindow(agentId, windowDays, 0);
    if (current === undefined) return undefined;
    const previous = await this.getMetricsWindow(agentId, windowDays, windowDays);
    if (previous === undefined) return current;
    return {
      ...current,
      previous: {
        concern: previous.concern,
        conversation: previous.conversation,
        self: previous.self,
        memory: previous.memory,
        relationship: previous.relationship,
        autonomy: previous.autonomy
      }
    };
  }

  private async getMetricsWindow(agentId: string, days: number, offsetDays: number): Promise<MetricsData | undefined> {
    const windowDays = Math.min(Math.max(Math.trunc(days), 1), 365);
    const agent = (await this.query<QueryResultRow>(`SELECT id FROM agents WHERE id=$1`, [agentId]))[0];
    if (agent === undefined) return undefined;
    const values = [agentId, windowDays];
    const windowQuery = <T extends QueryResultRow>(sql: string, parameters: readonly unknown[]): Promise<readonly T[]> => {
      const shifted = sql.replaceAll("now()", "now()-($3::int*interval '1 day')");
      return this.query<T>(shifted, shifted === sql ? parameters : [...parameters, offsetDays]);
    };
    const [concernSummary, concernLifetime, concernSwitches, closeReasons, motiveKinds, reflections, selfChanges, selfChangeTargets, stateChanges, memorySummary, memoryKinds, memoryPerspectives, relationshipCount, relationshipChanges, conversationSummary, duplicateThreads, noExternalActions, eventKinds, eventTargets, idle, gateDecisions, scheduledTasks, gateOutcomes] = await Promise.all([
      windowQuery<QueryResultRow>(`SELECT COUNT(*) FILTER (WHERE status='active')::int AS active,COUNT(*)::int AS total,
        COALESCE(AVG(length(focus)),0)::float8 AS "averageFocusLength",COALESCE(MAX(length(focus)),0)::int AS "maxFocusLength"
        FROM concerns WHERE agent_id=$1 AND deleted_at IS NULL`, [agentId]),
      windowQuery<QueryResultRow>(`WITH c AS (
        SELECT c.id,c.created_at,MIN(ca.occurred_at) FILTER (WHERE ca.kind='deactivated') AS deactivated_at
        FROM concerns c LEFT JOIN concern_activities ca ON ca.concern_id=c.id
        WHERE c.agent_id=$1 AND c.deleted_at IS NULL AND c.created_at>=now()-($2::int*interval '1 day') AND c.created_at<now()
        GROUP BY c.id,c.created_at)
        SELECT COALESCE(percentile_cont(0.5) WITHIN GROUP (ORDER BY EXTRACT(EPOCH FROM (LEAST(COALESCE(deactivated_at,now()),now())-created_at))/3600),0)::float8 AS "medianLifetimeHours",
        COALESCE(AVG(EXTRACT(EPOCH FROM (LEAST(COALESCE(deactivated_at,now()),now())-created_at))/3600),0)::float8 AS "averageLifetimeHours" FROM c`, values),
      windowQuery<QueryResultRow>(`WITH ordered AS (
        SELECT active_concern_id,LAG(active_concern_id) OVER (ORDER BY started_at,id) AS previous
        FROM agent_runs WHERE agent_id=$1 AND started_at>=now()-($2::int*interval '1 day') AND started_at<now())
        SELECT COUNT(*) FILTER (WHERE previous IS NOT NULL AND active_concern_id IS NOT NULL AND previous<>active_concern_id)::int AS switches FROM ordered`, values),
      windowQuery<QueryResultRow>(`SELECT COALESCE(ca.reason,'未分類') AS label,COUNT(*)::int AS value FROM concern_activities ca JOIN concerns c ON c.id=ca.concern_id
        WHERE c.agent_id=$1 AND ca.kind='deactivated' AND ca.occurred_at>=now()-($2::int*interval '1 day') AND ca.occurred_at<now() GROUP BY 1 ORDER BY 2 DESC,1`, values),
      windowQuery<QueryResultRow>(`SELECT motive AS label,COUNT(*)::int AS value FROM concerns c CROSS JOIN LATERAL jsonb_array_elements_text(c.motive_kinds) AS motive
        WHERE c.agent_id=$1 AND c.deleted_at IS NULL GROUP BY 1 ORDER BY 2 DESC,1`, [agentId]),
      windowQuery<QueryResultRow>(`SELECT COUNT(*)::int AS total,COUNT(*) FILTER (WHERE status='completed')::int AS completed,COUNT(*) FILTER (WHERE status='failed')::int AS failed
        FROM reflection_runs WHERE agent_id=$1 AND created_at>=now()-($2::int*interval '1 day') AND created_at<now()`, values),
      windowQuery<QueryResultRow>(`SELECT COUNT(*)::int AS value FROM self_changes WHERE agent_id=$1 AND occurred_at>=now()-($2::int*interval '1 day') AND occurred_at<now()`, values),
      windowQuery<QueryResultRow>(`SELECT scr.target AS label,COUNT(*)::int AS value FROM self_change_records scr JOIN self_changes sc ON sc.id=scr.self_change_id
        WHERE sc.agent_id=$1 AND sc.occurred_at>=now()-($2::int*interval '1 day') AND sc.occurred_at<now() GROUP BY 1 ORDER BY 2 DESC,1`, values),
      windowQuery<QueryResultRow>(`SELECT sc.target AS label,COUNT(*)::int AS value FROM state_changes sc JOIN agent_runs r ON r.id=sc.run_id
        WHERE r.agent_id=$1 AND r.started_at>=now()-($2::int*interval '1 day') AND r.started_at<now() GROUP BY 1 ORDER BY 2 DESC,1`, values),
      windowQuery<QueryResultRow>(`SELECT COUNT(*)::int AS total,COUNT(*) FILTER (WHERE created_at>=now()-($2::int*interval '1 day') AND created_at<now())::int AS recent FROM memories WHERE agent_id=$1`, values),
      windowQuery<QueryResultRow>(`SELECT kind AS label,COUNT(*)::int AS value FROM memories WHERE agent_id=$1 AND created_at>=now()-($2::int*interval '1 day') AND created_at<now() GROUP BY 1 ORDER BY 2 DESC,1`, values),
      windowQuery<QueryResultRow>(`SELECT perspective AS label,COUNT(*)::int AS value FROM memories WHERE agent_id=$1 AND created_at>=now()-($2::int*interval '1 day') AND created_at<now() GROUP BY 1 ORDER BY 2 DESC,1`, values),
      windowQuery<QueryResultRow>(`SELECT COUNT(*)::int AS subjects FROM person_models WHERE observer_agent_id=$1 AND subject_id<>$1`, [agentId]),
      windowQuery<QueryResultRow>(`SELECT COUNT(*)::int AS value FROM person_models WHERE observer_agent_id=$1 AND subject_id<>$1 AND updated_at>=now()-($2::int*interval '1 day') AND updated_at<now()`, values),
      windowQuery<QueryResultRow>(`WITH conversation_counts AS (SELECT cm.conversation_id,COUNT(*)::int AS count FROM conversation_messages cm JOIN conversations owned ON owned.id=cm.conversation_id WHERE owned.agent_id=$1 GROUP BY cm.conversation_id)
        SELECT COUNT(*)::int AS total,COUNT(*) FILTER (WHERE c.status='active')::int AS active,COUNT(*) FILTER (WHERE c.status='inactive')::int AS inactive,
        COUNT(*) FILTER (WHERE c.counterpart_subject_id <> 'user-main')::int AS peer,COUNT(*) FILTER (WHERE c.counterpart_subject_id='user-main')::int AS "user",
        COUNT(*) FILTER (WHERE c.counterpart_subject_id IS NULL)::int AS other,
        COUNT(*) FILTER (WHERE c.status='active' AND c.counterpart_subject_id <> 'user-main')::int AS "activePeer",
        COUNT(*) FILTER (WHERE c.status='active' AND c.counterpart_subject_id='user-main')::int AS "activeUser",
        COALESCE(AVG(COALESCE(m.count,0)),0)::float8 AS "averageMessages",COALESCE(AVG(c.response_turn_count),0)::float8 AS "averageTurns",
        COALESCE(AVG(EXTRACT(EPOCH FROM (COALESCE(c.last_activity_at,c.updated_at)-c.created_at))/60),0)::float8 AS "averageDurationMinutes"
        FROM conversations c LEFT JOIN conversation_counts m ON m.conversation_id=c.id WHERE c.agent_id=$1 AND (c.created_at>=now()-($2::int*interval '1 day') AND c.created_at<now() OR c.status='active')`, values),
      windowQuery<QueryResultRow>(`SELECT COUNT(*)::int AS value FROM (SELECT thread_key,counterpart_subject_id FROM conversations WHERE agent_id=$1 AND status='active' GROUP BY 1,2 HAVING COUNT(*)>1) duplicate`, [agentId]),
      windowQuery<QueryResultRow>(`SELECT COUNT(*)::int AS value FROM agent_runs r WHERE r.agent_id=$1 AND r.started_at>=now()-($2::int*interval '1 day') AND r.started_at<now() AND r.result#>>'{output,action,type}'='no-external-action'`, values),
      windowQuery<QueryResultRow>(`SELECT kind AS label,COUNT(*)::int AS value FROM events WHERE agent_id=$1 AND occurred_at>=now()-($2::int*interval '1 day') AND occurred_at<now() AND kind<>'tool-result' GROUP BY 1 ORDER BY 2 DESC,1`, values),
      windowQuery<QueryResultRow>(`SELECT COALESCE(observation#>>'{content,targetKind}',kind) AS label,COUNT(*)::int AS value FROM events WHERE agent_id=$1 AND occurred_at>=now()-($2::int*interval '1 day') AND occurred_at<now() AND kind='internal' GROUP BY 1 ORDER BY 2 DESC,1`, values),
      windowQuery<QueryResultRow>(`SELECT COUNT(*) FILTER (WHERE e.observation#>>'{content,targetKind}'='idle')::int AS idle,
        COUNT(*) FILTER (WHERE e.observation#>>'{content,targetKind}'='idle' AND r.result#>>'{output,action,type}'='respond')::int AS "idleResponses"
        FROM events e LEFT JOIN LATERAL (SELECT result FROM agent_runs WHERE event_id=e.id AND agent_id=e.agent_id ORDER BY started_at DESC,id DESC LIMIT 1) r ON true
        WHERE e.agent_id=$1 AND e.occurred_at>=now()-($2::int*interval '1 day') AND e.occurred_at<now()`, values),
      windowQuery<QueryResultRow>(`SELECT g.decision AS label,COUNT(*)::int AS value FROM observation_gate_decisions g JOIN events e ON e.id=g.event_id WHERE e.agent_id=$1 AND g.created_at>=now()-($2::int*interval '1 day') AND g.created_at<now() GROUP BY 1 ORDER BY 2 DESC,1`, values),
      windowQuery<QueryResultRow>(`SELECT status AS label,COUNT(*)::int AS value FROM scheduled_tasks WHERE agent_id=$1 AND updated_at>=now()-($2::int*interval '1 day') AND updated_at<now() GROUP BY 1 ORDER BY 2 DESC,1`, values),
      windowQuery<QueryResultRow>(`SELECT
        COUNT(*) FILTER (WHERE g.decision='engage')::int AS engage,
        COUNT(*) FILTER (WHERE g.decision='ignore')::int AS ignore,
        COUNT(*) FILTER (WHERE g.decision='engage' AND r.result#>>'{output,action,type}'='respond')::int AS "engageRespond",
        COUNT(*) FILTER (WHERE g.decision='engage' AND r.result#>>'{output,action,type}'='no-external-action')::int AS "engageNoAction"
        FROM observation_gate_decisions g JOIN events e ON e.id=g.event_id
        LEFT JOIN LATERAL (SELECT result FROM agent_runs WHERE event_id=e.id AND agent_id=e.agent_id ORDER BY started_at DESC,id DESC LIMIT 1) r ON true
        WHERE e.agent_id=$1 AND e.occurred_at>=now()-($2::int*interval '1 day') AND e.occurred_at<now()`, values)
    ]);
    const concernEvents = (await windowQuery<QueryResultRow>(`SELECT COUNT(*) FILTER (WHERE ca.kind IN ('created','derived'))::int AS created,COUNT(*) FILTER (WHERE ca.kind='deactivated')::int AS deactivated
      FROM concern_activities ca JOIN concerns c ON c.id=ca.concern_id WHERE c.agent_id=$1 AND ca.occurred_at>=now()-($2::int*interval '1 day') AND ca.occurred_at<now()`, values))[0];
    const row = <T extends Record<string, unknown>>(value: QueryResultRow | undefined): T => (value ?? {}) as T;
    const metricRows = (items: readonly QueryResultRow[]): readonly { label: string; value: number }[] => items.map((item) => ({ label: String(item.label ?? "—"), value: Number(item.value ?? 0) }));
    const cs = row<{ active: number; total: number; averageFocusLength: number; maxFocusLength: number }>(concernSummary[0]);
    const cl = row<{ medianLifetimeHours: number; averageLifetimeHours: number }>(concernLifetime[0]);
    const conv = row<{ total: number; active: number; inactive: number; peer: number; user: number; other: number; activePeer: number; activeUser: number; averageMessages: number; averageTurns: number; averageDurationMinutes: number }>(conversationSummary[0]);
    return {
      windowDays, generatedAt: new Date(),
      concern: { active: Number(cs.active ?? 0), total: Number(cs.total ?? 0), switches: Number(concernSwitches[0]?.switches ?? 0), created: Number(concernEvents?.created ?? 0), deactivated: Number(concernEvents?.deactivated ?? 0), medianLifetimeHours: Number(cl.medianLifetimeHours ?? 0), averageLifetimeHours: Number(cl.averageLifetimeHours ?? 0), averageFocusLength: Number(cs.averageFocusLength ?? 0), maxFocusLength: Number(cs.maxFocusLength ?? 0), closeReasons: metricRows(closeReasons), motiveKinds: metricRows(motiveKinds) },
      conversation: { total: Number(conv.total ?? 0), active: Number(conv.active ?? 0), inactive: Number(conv.inactive ?? 0), peer: Number(conv.peer ?? 0), user: Number(conv.user ?? 0), other: Number(conv.other ?? 0), activePeer: Number(conv.activePeer ?? 0), activeUser: Number(conv.activeUser ?? 0), averageMessages: Number(conv.averageMessages ?? 0), averageTurns: Number(conv.averageTurns ?? 0), averageDurationMinutes: Number(conv.averageDurationMinutes ?? 0), duplicateActiveThreads: Number(duplicateThreads[0]?.value ?? 0), noExternalActions: Number(noExternalActions[0]?.value ?? 0) },
      self: { reflections: Number(reflections[0]?.total ?? 0), completedReflections: Number(reflections[0]?.completed ?? 0), failedReflections: Number(reflections[0]?.failed ?? 0), selfChanges: Number(selfChanges[0]?.value ?? 0), selfChangeTargets: metricRows(selfChangeTargets), stateChanges: metricRows(stateChanges) },
      memory: { total: Number(memorySummary[0]?.total ?? 0), recent: Number(memorySummary[0]?.recent ?? 0), kinds: metricRows(memoryKinds), perspectives: metricRows(memoryPerspectives) },
      relationship: { subjects: Number(relationshipCount[0]?.subjects ?? 0), changes: Number(relationshipChanges[0]?.value ?? 0) },
      autonomy: { events: metricRows(eventKinds), targets: metricRows(eventTargets), idle: Number(idle[0]?.idle ?? 0), idleResponses: Number(idle[0]?.idleResponses ?? 0), gateDecisions: metricRows(gateDecisions), engage: Number(gateOutcomes[0]?.engage ?? 0), ignore: Number(gateOutcomes[0]?.ignore ?? 0), engageRespond: Number(gateOutcomes[0]?.engageRespond ?? 0), engageNoAction: Number(gateOutcomes[0]?.engageNoAction ?? 0), scheduledTasks: metricRows(scheduledTasks) }
    };
  }
}
