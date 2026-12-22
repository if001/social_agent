import { createHash, randomUUID } from "node:crypto";
import { lstat, rename } from "node:fs/promises";
import { resolve, sep } from "node:path";
import type { Pool } from "pg";
import { DomainError, initialSelfFromConfig, type InitialSelfConfig } from "../domain/contracts.js";
import { initialSelfPersonModelChanges } from "../application/initial-self-person-model.js";
import type { SchedulerTimings } from "../config/config.js";
import { and, asc, eq, ne, sql } from "drizzle-orm";
import { createRuntimeDatabase } from "../infrastructure/persistence/runtime-database.js";
import { advisoryLocks, agentRuns, agents, agentStates, autonomousSchedules, backgroundExperiences, concernActivities, concernReevaluationBatchMemories, concernReevaluationBatches, concernWebEvidence, concerns, conversationMessages, conversationRouteDecisions, conversations, emotionEpisodes, eventExperiences, eventProjections, eventSubjects, events, experienceIntegrations, g3Tasks, memories, memoryMutations, memorySubjects, memoryWebEvidence, messageProcessing, messageReceipts, messageRelations, messages, observationGateDecisions, outboxMessages, personBasicKnowledge, personModelAspects, personModels, personTopicAssignments, personTopicClusters, predictionRecords, reflectionAttempts, reflectionMemoryBatches, reflectionResolutions, reflectionRuns, reflectionToolExecutions, runtimeCorrelations, runtimeRateWindows, scheduledTasks, selfChangeRecords, selfChanges, stateChanges, toolExecutions } from "../infrastructure/persistence/schema.js";
import { ConcernRepository } from "../infrastructure/persistence/concern-repository.js";
import { recordPersonModelAspectHistory } from "../infrastructure/persistence/postgres-person-model-history.js";

// Move runtime-owned data out of the active roots; never recursively delete a configured path.
type ResetTimings = Pick<SchedulerTimings, "autonomyReviewIntervalMs" | "stateReviewIntervalMs"> & Partial<Pick<SchedulerTimings, "concernFormationIntervalMs" | "personReviewQuietMs">>;

export async function resetRuntime(pool: Pool, configs: readonly InitialSelfConfig[], roots: readonly string[], timings: ResetTimings = { autonomyReviewIntervalMs: 86_400_000, concernFormationIntervalMs: 86_400_000, stateReviewIntervalMs: 86_400_000, personReviewQuietMs: 600_000 }): Promise<{ agents: string[]; archivedDirectories: string[] }> {
  const paths = [...new Set(roots.map(path => resolve(path)))];
  const cwd = resolve(process.cwd());
  const runtimeRoot = resolve(cwd, "var");
  for (const path of paths) {
    if (path === cwd || !path.startsWith(`${runtimeRoot}${sep}`) || paths.some(other => other !== path && path.startsWith(`${other}${sep}`))) throw new Error("Reset roots must be separate runtime directories inside the project var directory");
    const relativeParts = path.slice(cwd.length + 1).split(sep);
    let current = cwd;
    for (const part of relativeParts) {
      current = resolve(current, part);
      const info = await lstat(current).catch((error: unknown) => { if ((error as NodeJS.ErrnoException).code === "ENOENT") return undefined; throw error; });
      if (info?.isSymbolicLink()) throw new Error("Reset roots must not contain symbolic links");
    }
  }
  const moved: { from: string; to: string }[] = [];
  let committed = false;
  try {
    const database = createRuntimeDatabase(pool);
    const agentIds = await database.transaction(async (tx) => {
      // PostgreSQL-native: reset must serialize against process advisory locks.
      await tx.execute(sql`SET LOCAL lock_timeout = '5s'`);
      await tx.execute(sql.raw("LOCK TABLE app.agents, app.agent_lock_keys IN EXCLUSIVE MODE"));
      const storedAgents = await tx.select({ id: agents.id }).from(agents).orderBy(asc(agents.id));
      if (storedAgents.length === 0) throw new Error("No agents to reset");
      for (const { id } of storedAgents) {
        if (configs.filter(config => config.agent.id === id).length !== 1) throw new Error(`Exactly one initial Self config is required for ${id}`);
        const stored = await tx.select({ key: advisoryLocks.lockKey }).from(advisoryLocks).where(eq(advisoryLocks.agentId, id)).limit(1);
        const key = stored[0]?.key ?? createHash("sha256").update(id).digest().readBigInt64BE();
        const lock = await tx.execute(sql<{ acquired: boolean }>`SELECT pg_try_advisory_xact_lock(${key}) AS acquired`);
        if (lock.rows[0]?.acquired !== true) throw new Error(`Stop the bot before resetting: ${id}`);
      }
      for (const table of [
        reflectionToolExecutions, reflectionResolutions, reflectionMemoryBatches, reflectionAttempts, selfChangeRecords, selfChanges, reflectionRuns,
        stateChanges, toolExecutions,
        concernReevaluationBatchMemories, concernReevaluationBatches, concernWebEvidence, concernActivities, concerns,
        conversationRouteDecisions, conversationMessages, conversations,
        messageProcessing, messageRelations, messages,
        observationGateDecisions, emotionEpisodes, eventProjections, eventExperiences, eventSubjects, experienceIntegrations, agentRuns, events,
        memoryWebEvidence, memorySubjects, memoryMutations, personTopicAssignments, personTopicClusters, memories,
        backgroundExperiences, personBasicKnowledge, predictionRecords, g3Tasks, scheduledTasks, autonomousSchedules,
        outboxMessages, messageReceipts, runtimeCorrelations, runtimeRateWindows
      ]) await tx.delete(table);
      for (const { id } of storedAgents) {
      const config = configs.find(config => config.agent.id === id);
      if (!config) throw new Error(`Missing initial Self: ${id}`);
      const { initialState } = config;
      const now = Date.now();
      await tx.insert(autonomousSchedules).values([
        { id: `idle:${id}`, agentId: id, kind: "idle", reason: "一定期間の無活動を契機に、現在のSelf、State、Memoryから行動を検討する", nextDueAt: new Date(now + timings.autonomyReviewIntervalMs) },
        { id: `concern-formation:${id}`, agentId: id, kind: "concern-formation", reason: "Self、経験、関係、探索領域から今後も残る関心を形成する", nextDueAt: new Date(now + (timings.concernFormationIntervalMs ?? timings.autonomyReviewIntervalMs)) },
        { id: `reflection:${id}`, agentId: id, kind: "reflection", reason: "蓄積したEvent logをMemoryと長期状態へ統合する", nextDueAt: new Date(now + timings.stateReviewIntervalMs) },
        { id: `person-review:${id}`, agentId: id, kind: "person-review", reason: "会話の区切りでPersonBasicKnowledgeとperson_modelを更新する", nextDueAt: new Date(now + (timings.personReviewQuietMs ?? 600_000)) }
      ]);
      const initialSelf = initialSelfFromConfig(config);
      for (const configured of config.personModels.filter(({ subjectId }) => subjectId !== id)) {
        if (configured.subjectId === "user-main") continue;
        const subject = (await tx.select({ id: agents.id }).from(agents).where(eq(agents.id, configured.subjectId)).limit(1))[0];
        if (subject === undefined) throw new DomainError("VALIDATION", `Unknown subject_id: ${configured.subjectId}`);
      }
      const updatedAt = new Date();
      await tx.update(agentStates).set({ version: 0, updatedAt }).where(eq(agentStates.agentId, id));
      const insertedSelfModel = await tx.insert(personModels).values({ id: `self:${id}`, observerAgentId: id, subjectId: id, version: 0 }).onConflictDoNothing({ target: [personModels.observerAgentId, personModels.subjectId] }).returning({ id: personModels.id });
      const selfModel = insertedSelfModel[0] ?? (await tx.select({ id: personModels.id }).from(personModels).where(and(eq(personModels.observerAgentId, id), eq(personModels.subjectId, id))).limit(1))[0];
      if (selfModel === undefined) throw new Error(`self person model was not found: ${id}`);
      const previousSelfAspects = await tx.select({ aspect: personModelAspects.aspect, summary: personModelAspects.summary }).from(personModelAspects).where(eq(personModelAspects.personModelId, selfModel.id));
      for (const previous of previousSelfAspects) await recordPersonModelAspectHistory(tx, { agentId: id, personModelId: selfModel.id, subjectId: id, aspect: previous.aspect, operation: "remove", beforeSummary: previous.summary, sourceKind: "initial-self", changedAt: updatedAt });
      await tx.delete(personModelAspects).where(eq(personModelAspects.personModelId, selfModel.id));
      for (const change of initialSelfPersonModelChanges(config)) {
        await tx.insert(personModelAspects).values({ personModelId: selfModel.id, aspect: change.aspect, summary: change.summary, evidenceMemoryIds: [], evidenceEventIds: [], sourceKind: "initial-self", createdAt: updatedAt, updatedAt })
          .onConflictDoUpdate({ target: [personModelAspects.personModelId, personModelAspects.aspect], set: { summary: change.summary, evidenceMemoryIds: [], evidenceEventIds: [], sourceReflectionId: null, sourceKind: "initial-self", updatedAt } });
        await recordPersonModelAspectHistory(tx, { agentId: id, personModelId: selfModel.id, subjectId: id, aspect: change.aspect, operation: "initial", afterSummary: change.summary, sourceKind: "initial-self", changedAt: updatedAt });
      }
      await tx.update(personModels).set({ version: sql`${personModels.version}+1`, updatedAt }).where(eq(personModels.id, selfModel.id));
      await tx.delete(personModels).where(and(eq(personModels.observerAgentId, id), ne(personModels.subjectId, id)));
      for (const configured of config.personModels.filter(({ subjectId }) => subjectId !== id)) {
        const modelId = `other:${id}:${configured.subjectId}`;
        await tx.insert(personModels).values({ id: modelId, observerAgentId: id, subjectId: configured.subjectId, version: 0 }).onConflictDoNothing({ target: [personModels.observerAgentId, personModels.subjectId] });
        const stored = (await tx.select({ id: personModels.id }).from(personModels).where(and(eq(personModels.observerAgentId, id), eq(personModels.subjectId, configured.subjectId))).limit(1))[0];
        if (stored === undefined) throw new Error(`person model was not created: ${configured.subjectId}`);
        await tx.delete(personModelAspects).where(eq(personModelAspects.personModelId, stored.id));
        for (const [aspect, value] of Object.entries(configured.aspects)) {
          if (value === undefined) continue;
          await tx.insert(personModelAspects).values({ personModelId: stored.id, aspect: aspect as "character" | "values" | "communicationStyle" | "boundaries" | "stance", summary: value.summary, evidenceMemoryIds: [], evidenceEventIds: [], sourceKind: "initial-self", createdAt: updatedAt, updatedAt });
          await recordPersonModelAspectHistory(tx, { agentId: id, personModelId: stored.id, subjectId: configured.subjectId, aspect, operation: "initial", afterSummary: value.summary, sourceKind: "initial-self", changedAt: updatedAt });
        }
        await tx.update(personModels).set({ version: sql`${personModels.version}+1`, updatedAt }).where(eq(personModels.id, stored.id));
      }
      await new ConcernRepository(tx).replace(id, initialState.concerns, updatedAt);
      }
    const suffix = `.before-reset-${randomUUID()}`;
    for (const from of paths) {
      const to = from + suffix;
      try { await rename(from, to); moved.push({ from, to }); }
      catch (error) { if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error; }
    }
      return storedAgents.map(({ id }) => id);
    });
    committed = true;
    return { agents: agentIds, archivedDirectories: moved.map(item => item.to) };
  } catch (error) {
    if (!committed) {
      for (const item of moved.reverse()) await rename(item.to, item.from);
    }
    throw error;
  } finally { /* transaction owns its client */ }
}
