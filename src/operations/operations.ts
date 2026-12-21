import type { Pool } from "pg";

import { DomainError, initialSelfFromConfig, type BackgroundExperienceFile, type InitialSelfConfig } from "../domain/contracts.js";
import { initialSelfPersonModelChanges } from "../application/initial-self-person-model.js";
import { replaceBackgroundExperiences } from "./background-experiences.js";
import type { SchedulerTimings } from "../config/config.js";

import type { AddressedFileQueue, DeadLetter } from "../infrastructure/queue/addressed-file-queue.js";
import type { LifecycleState } from "../bootstrap/lifecycle.js";
import { redactSecrets } from "../observability/redaction.js";
import { and, eq, inArray, sql } from "drizzle-orm";
import { createRuntimeDatabase } from "../infrastructure/persistence/runtime-database.js";
import { agentFamilies, agents, agentStates, autonomousSchedules, personModelAspects, personModels } from "../infrastructure/persistence/schema.js";
import { recordPersonModelAspectHistory } from "../infrastructure/persistence/postgres-person-model-history.js";
import { ConcernRepository } from "../infrastructure/persistence/concern-repository.js";


export async function requireSelfPersonModel(pool: Pool, agentId: string): Promise<void> {
  const database = createRuntimeDatabase(pool);
  const model = (await database.db.select({ id: personModels.id }).from(personModels).where(and(eq(personModels.observerAgentId, agentId), eq(personModels.subjectId, agentId))).limit(1))[0];
  if (model === undefined) throw new Error(`Self person model is required: ${agentId}`);
}
export async function registerInitialAgents(pool: Pool, configs: readonly InitialSelfConfig[]): Promise<void> {
  const database = createRuntimeDatabase(pool);
  await database.transaction(async (tx) => {
    for (const config of configs) {
      await tx.insert(agentFamilies).values({ id: config.family.id, name: config.family.name }).onConflictDoNothing({ target: agentFamilies.id });
      await tx.insert(agents).values({ id: config.agent.id, familyId: config.family.id }).onConflictDoNothing({ target: agents.id });
    }
  });
}

type InitializationTimings = Pick<SchedulerTimings, "autonomyReviewIntervalMs" | "stateReviewIntervalMs"> & Partial<Pick<SchedulerTimings, "concernFormationIntervalMs" | "personReviewQuietMs">>;

export async function initializeAgent(pool: Pool, config: InitialSelfConfig, timings: InitializationTimings = { autonomyReviewIntervalMs: 86_400_000, concernFormationIntervalMs: 86_400_000, stateReviewIntervalMs: 86_400_000, personReviewQuietMs: 600_000 }, options: { readonly overwriteConfiguredSelf?: boolean; readonly backgroundExperience?: BackgroundExperienceFile } = {}): Promise<void> {
  const { family, agent, initialState } = config;
  const initialSelf = initialSelfFromConfig(config);
  const database = createRuntimeDatabase(pool);
  const initializedAt = new Date();
  await database.transaction(async (tx) => {
    await tx.insert(agentFamilies).values({ id: family.id, name: family.name }).onConflictDoNothing({ target: agentFamilies.id });
    await tx.insert(agents).values({ id: agent.id, familyId: family.id }).onConflictDoNothing({ target: agents.id });
    const insertedSelfModel = await tx.insert(personModels).values({ id: `self:${agent.id}`, observerAgentId: agent.id, subjectId: agent.id, version: 0 }).onConflictDoNothing({ target: [personModels.observerAgentId, personModels.subjectId] }).returning({ id: personModels.id });
    for (const configured of config.personModels.filter(({ subjectId }) => subjectId !== agent.id)) {
      if (configured.subjectId === "user-main") continue;
      const subject = (await tx.select({ id: agents.id }).from(agents).where(eq(agents.id, configured.subjectId)).limit(1))[0];
      if (subject === undefined) throw new DomainError("VALIDATION", `Unknown subject_id: ${configured.subjectId}`);
    }
    if (insertedSelfModel.length === 1 || options.overwriteConfiguredSelf === true) {
      const selfModel = insertedSelfModel[0] ?? (await tx.select({ id: personModels.id }).from(personModels).where(and(eq(personModels.observerAgentId, agent.id), eq(personModels.subjectId, agent.id))).limit(1))[0];
      if (selfModel === undefined) throw new Error("self person model was not created");
      const now = new Date();
      const previousSelfAspects = await tx.select({ aspect: personModelAspects.aspect, summary: personModelAspects.summary }).from(personModelAspects).where(eq(personModelAspects.personModelId, selfModel.id));
      for (const previous of previousSelfAspects) await recordPersonModelAspectHistory(tx, { agentId: agent.id, personModelId: selfModel.id, subjectId: agent.id, aspect: previous.aspect, operation: "remove", beforeSummary: previous.summary, sourceKind: "initial-self", changedAt: now });
      await tx.delete(personModelAspects).where(eq(personModelAspects.personModelId, selfModel.id));
      for (const change of initialSelfPersonModelChanges(config)) {
        await tx.insert(personModelAspects).values({ personModelId: selfModel.id, aspect: change.aspect, summary: change.summary, evidenceMemoryIds: [], evidenceEventIds: [], sourceKind: "initial-self", createdAt: now, updatedAt: now })
          .onConflictDoUpdate({ target: [personModelAspects.personModelId, personModelAspects.aspect], set: { summary: change.summary, evidenceMemoryIds: [], evidenceEventIds: [], sourceReflectionId: null, sourceKind: "initial-self", updatedAt: now } });
        await recordPersonModelAspectHistory(tx, { agentId: agent.id, personModelId: selfModel.id, subjectId: agent.id, aspect: change.aspect, operation: "initial", afterSummary: change.summary, sourceKind: "initial-self", changedAt: now });
      }
      await tx.update(personModels).set({ version: sql`${personModels.version}+1`, updatedAt: now }).where(eq(personModels.id, selfModel.id));
    }
    for (const configured of config.personModels.filter(({ subjectId }) => subjectId !== agent.id)) {
      const stored = (await tx.select({ id: personModels.id }).from(personModels).where(and(eq(personModels.observerAgentId, agent.id), eq(personModels.subjectId, configured.subjectId))).limit(1))[0];
      if (stored !== undefined && options.overwriteConfiguredSelf !== true) continue;
      const modelId = stored?.id ?? `other:${agent.id}:${configured.subjectId}`;
      const now = new Date();
      if (stored === undefined) await tx.insert(personModels).values({ id: modelId, observerAgentId: agent.id, subjectId: configured.subjectId, version: 0, createdAt: now, updatedAt: now });
      const previousAspects = await tx.select({ aspect: personModelAspects.aspect, summary: personModelAspects.summary }).from(personModelAspects).where(eq(personModelAspects.personModelId, modelId));
      for (const previous of previousAspects) await recordPersonModelAspectHistory(tx, { agentId: agent.id, personModelId: modelId, subjectId: configured.subjectId, aspect: previous.aspect, operation: "remove", beforeSummary: previous.summary, sourceKind: "initial-self", changedAt: now });
      await tx.delete(personModelAspects).where(eq(personModelAspects.personModelId, modelId));
      for (const [aspect, value] of Object.entries(configured.aspects)) {
        if (value === undefined) continue;
        await tx.insert(personModelAspects).values({ personModelId: modelId, aspect: aspect as "character" | "values" | "communicationStyle" | "boundaries" | "stance", summary: value.summary, evidenceMemoryIds: [], evidenceEventIds: [], sourceKind: "initial-self", createdAt: now, updatedAt: now });
        await recordPersonModelAspectHistory(tx, { agentId: agent.id, personModelId: modelId, subjectId: configured.subjectId, aspect, operation: "initial", afterSummary: value.summary, sourceKind: "initial-self", changedAt: now });
      }
      await tx.update(personModels).set({ version: sql`${personModels.version}+1`, updatedAt: now }).where(eq(personModels.id, modelId));
    }
    const insertedState = await tx.insert(agentStates).values({ agentId: agent.id }).onConflictDoNothing({ target: agentStates.agentId }).returning({ agentId: agentStates.agentId });
    if (insertedState.length === 1) await new ConcernRepository(tx).replace(agent.id, initialState.concerns);
    if (options.overwriteConfiguredSelf === true) {
      const now = new Date();
      await tx.update(agentFamilies).set({ name: family.name, updatedAt: now }).where(eq(agentFamilies.id, family.id));
      await tx.update(agents).set({ familyId: family.id, updatedAt: now }).where(eq(agents.id, agent.id));
      await tx.update(agentStates).set({ version: sql`${agentStates.version}+1`, updatedAt: now }).where(eq(agentStates.agentId, agent.id));
    }
    await tx.delete(autonomousSchedules).where(and(eq(autonomousSchedules.agentId, agent.id), inArray(autonomousSchedules.kind, ["state-review", "memory-recall", "autonomy-review", "concern-due"])));
    // Persist the same clock value as `updatedAt`; otherwise a slow transaction
    // shortens an interval before the scheduler has ever seen it.
    const scheduledAt = new Date();
    const now = scheduledAt.getTime();
    await tx.insert(autonomousSchedules).values([
      { id: `idle:${agent.id}`, agentId: agent.id, kind: "idle", reason: "一定期間の無活動を契機に、現在のSelf、State、Memoryから行動を検討する", nextDueAt: new Date(now + timings.autonomyReviewIntervalMs), updatedAt: scheduledAt },
      { id: `concern-formation:${agent.id}`, agentId: agent.id, kind: "concern-formation", reason: "Self、経験、関係、探索領域から今後も残る関心を形成する", nextDueAt: new Date(now + (timings.concernFormationIntervalMs ?? timings.autonomyReviewIntervalMs)), updatedAt: scheduledAt },
      { id: `reflection:${agent.id}`, agentId: agent.id, kind: "reflection", reason: "蓄積したEvent logをMemoryと長期状態へ統合する", nextDueAt: new Date(now + timings.stateReviewIntervalMs), updatedAt: scheduledAt },
      { id: `person-review:${agent.id}`, agentId: agent.id, kind: "person-review", reason: "会話の区切りでPersonBasicKnowledgeとperson_modelを更新する", nextDueAt: new Date(now + (timings.personReviewQuietMs ?? 600_000)), updatedAt: scheduledAt }
    ]).onConflictDoNothing({ target: autonomousSchedules.id });
  });
  if (options.backgroundExperience !== undefined) {
    if (options.backgroundExperience.agentId !== agent.id) throw new Error("Background Experience agentId does not match the initialized agent");
    await replaceBackgroundExperiences(pool, options.backgroundExperience, agent.id);
  }
}

export type HealthSnapshot = { readonly state: LifecycleState; readonly accepting: boolean; readonly ready: boolean; readonly dependencies: Readonly<Record<string, "up" | "down">> };
export function healthSnapshot(state: LifecycleState, dependencies: Readonly<Record<string, "up" | "down">>): HealthSnapshot {
  const dependencyReady = Object.values(dependencies).every((value) => value === "up");
  return { state, accepting: state === "ready" || state === "degraded", ready: state === "ready" && dependencyReady, dependencies };
}

export type ArtifactMetadata = { readonly createdAt: string; readonly buildRevision: string; readonly promptVersion: string; readonly config: unknown };
export function createArtifactMetadata(input: { readonly now: Date; readonly buildRevision: string; readonly promptVersion: string; readonly config: unknown }): ArtifactMetadata {
  return { createdAt: input.now.toISOString(), buildRevision: input.buildRevision, promptVersion: input.promptVersion, config: redactSecrets(input.config) };
}

export const backupTargets = ["PostgreSQL database", "Addressed File Queue root", "evaluation artifacts", "feedback exports"] as const;
export async function listDeadLetters(queue: AddressedFileQueue, destination: string): Promise<readonly DeadLetter[]> { return queue.inspectDeadLetters(destination); }
export async function requeueDeadLetter(queue: AddressedFileQueue, destination: string, file: string): Promise<void> { await queue.requeueDeadLetter(destination, file); }
