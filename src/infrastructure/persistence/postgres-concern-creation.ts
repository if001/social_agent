import { randomUUID } from "node:crypto";

import { and, desc, eq, ilike, inArray, ne, or } from "drizzle-orm";

import { buildConcernFocusContext, type ConcernCreationContext, type ConcernCreationRepository, type ConcernCandidate, type CreationPolicy, type CreateConcernInput } from "../../application/concern-create.js";
import { AgentDesireSchema, ConcernSchema, PersistedSelfSchema, type Concern, type ConcernCloseReason } from "../../domain/contracts.js";
import { describePersonModel } from "../../application/other-person-model.js";
import { firstConcernFocusSubject } from "../../application/concern-create.js";
import { PostgresPersonKnowingProfileService } from "./postgres-person-knowing-profile.js";
import { PostgresPersonModelRepository } from "./postgres-person-model.js";
import { PostgresPersonTopicClusterRepository } from "./postgres-person-topic-cluster.js";
import { SequenceIdGenerator } from "../system.js";
import { buildAgentSubstrate, defaultStaticSubstrateProfile, substrateView, type StaticSubstrateProfile, type SubstrateCapabilities } from "../../application/substrate.js";
import { selfChangeText } from "../../application/self-change.js";
import { toEmotionEpisodeView } from "../../domain/emotion.js";
import { PostgresEmotionEpisodeRepository } from "./postgres-emotion-episode.js";
import { userMainSubjectId } from "../../application/canonical-subject.js";
import type { RuntimeDatabase } from "./runtime-database.js";
import { agentRuns, backgroundExperiences as backgroundExperienceRows, concerns, concernActivities, concernWebEvidence, eventExperiences, eventSubjects, memories, selfChanges, personModelAspects, personModels } from "./schema.js";

function stringFacts(value: unknown): readonly string[] {
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === "string") : [];
}

function sample<T>(values: readonly T[], random: () => number, count: number): readonly T[] {
  const copy = [...values];
  for (let index = copy.length - 1; index > 0; index -= 1) {
    const swap = Math.floor(random() * (index + 1));
    const current = copy[index];
    const other = copy[swap];
    if (current === undefined || other === undefined) continue;
    copy[index] = other;
    copy[swap] = current;
  }
  return copy.slice(0, count);
}

export type ConcernCreationOptions = {
  readonly explorationDomains?: readonly string[];
  readonly tools?: readonly string[];
  readonly substrateProfile?: StaticSubstrateProfile;
  readonly substrateCapabilities?: SubstrateCapabilities;
  readonly random?: () => number;
};

/**
 * Loads the creation context and commits one active Concern with its Activity.
 * The insert intentionally does not check for an active Concern: the partial
 * one-active index is the final invariant, and create assumes active 0.
 */
export class PostgresConcernCreationRepository implements ConcernCreationRepository {
  private readonly random: () => number;
  constructor(private readonly database: RuntimeDatabase, private readonly options: ConcernCreationOptions = {}) {
    this.random = options.random ?? Math.random;
  }

  async loadParent(agentId: string, concernId: string): Promise<Concern | undefined> {
    const row = (await this.database.db.select({ id: concerns.id, focus: concerns.focus, motiveKinds: concerns.motiveKinds, status: concerns.status }).from(concerns).where(and(eq(concerns.agentId, agentId), eq(concerns.id, concernId))).limit(1))[0];
    return row === undefined ? undefined : ConcernSchema.parse(row);
  }

  async loadContext(agentId: string, input: CreateConcernInput, parent?: Concern): Promise<ConcernCreationContext> {
    const otherModelRows = await this.database.db.select({ subjectId: personModels.subjectId, aspect: personModelAspects.aspect, summary: personModelAspects.summary }).from(personModels).leftJoin(personModelAspects, eq(personModelAspects.personModelId, personModels.id)).where(and(eq(personModels.observerAgentId, agentId), ne(personModels.subjectId, agentId)));
    const otherModelsBySubject = new Map<string, { aspect: string; summary: string }[]>();
    for (const row of otherModelRows) {
      if (row.aspect === null || row.summary === null) continue;
      const aspects = otherModelsBySubject.get(row.subjectId) ?? [];
      aspects.push({ aspect: row.aspect, summary: row.summary });
      otherModelsBySubject.set(row.subjectId, aspects);
    }
    const selfAspects = await this.database.db.select({ aspect: personModelAspects.aspect, summary: personModelAspects.summary }).from(personModelAspects).innerJoin(personModels, eq(personModels.id, personModelAspects.personModelId)).where(and(eq(personModels.observerAgentId, agentId), eq(personModels.subjectId, agentId)));
    const self = PersistedSelfSchema.parse(Object.fromEntries(selfAspects.map(({ aspect, summary }) => [aspect, summary])));
    const targetSubjectIds = input.eventId === undefined ? [] : (await this.database.db.select({ subjectId: eventSubjects.subjectId }).from(eventSubjects).where(eq(eventSubjects.eventId, input.eventId))).map(({ subjectId }) => subjectId).sort();
    const effectiveSubjects = targetSubjectIds.length === 0 ? [userMainSubjectId] : targetSubjectIds;
    const otherPersonModels = [...otherModelsBySubject.entries()].filter(([subjectId]) => effectiveSubjects.includes(subjectId)).slice(0, 8).map(([, aspects]) => ({ description: describePersonModel({ aspects }).slice(0, 400) }));
    const profileSubjectId = input.eventId === undefined ? userMainSubjectId : firstConcernFocusSubject(effectiveSubjects, agentId);
    const profile = profileSubjectId === undefined ? undefined : await new PostgresPersonKnowingProfileService(this.database, new PostgresPersonModelRepository(this.database, new SequenceIdGenerator([]), () => new Date()), new PostgresPersonTopicClusterRepository(this.database)).compute(agentId, profileSubjectId);

    const experiences = await this.database.db.select({ summary: eventExperiences.summary, facts: eventExperiences.facts }).from(eventExperiences).where(eq(eventExperiences.agentId, agentId)).orderBy(desc(eventExperiences.occurredAt)).limit(4);
    const backgroundExperienceRowsForAgent = await this.database.db.select({ place: backgroundExperienceRows.place, relationship: backgroundExperienceRows.relationship, action: backgroundExperienceRows.action, feeling: backgroundExperienceRows.feeling, outcome: backgroundExperienceRows.outcome, lesson: backgroundExperienceRows.lesson }).from(backgroundExperienceRows).where(eq(backgroundExperienceRows.agentId, agentId)).orderBy(desc(backgroundExperienceRows.occurredAt)).limit(4);
    const backgroundExperiences = backgroundExperienceRowsForAgent.map(({ place, relationship, action, feeling, outcome, lesson }) => ({ content: [place, relationship, action, feeling, outcome, lesson].filter((value) => value.trim() !== "").join(" ") }));
    const latestDesire = input.currentDesire ?? this.desireFromResult((await this.database.db.select({ result: agentRuns.result }).from(agentRuns).where(eq(agentRuns.agentId, agentId)).orderBy(desc(agentRuns.startedAt)).limit(1))[0]?.result);
    const queryText = [
      parent?.focus,
      input.experience?.summary,
      input.observation?.summary,
      latestDesire?.focus
    ].filter((value): value is string => typeof value === "string" && value.trim() !== "").join(" ");
    const tokens = queryText.split(/[\s、。・/]+/u).map((token) => token.trim()).filter((token) => token.length >= 2).slice(0, 8);
    const matched = tokens.length === 0 ? [] : await this.database.db.select({ content: memories.content }).from(memories).where(and(eq(memories.agentId, agentId), ne(memories.kind, "self-change"), or(...tokens.map((token) => ilike(memories.content, `%${token}%`))))).orderBy(desc(memories.occurredAt)).limit(8);
    const recentMemories = [...(input.contextMemories ?? []), ...(matched.length >= 8 ? matched : [...matched, ...(await this.database.db.select({ content: memories.content }).from(memories).where(and(eq(memories.agentId, agentId), ne(memories.kind, "self-change"))).orderBy(desc(memories.occurredAt)).limit(8))])]
      .filter((row, index, values) => values.findIndex((value) => value.content === row.content) === index).slice(0, 8);
    const latestSelfChange = (await this.database.db.select({ changed: selfChanges.changed, preserved: selfChanges.preserved, reason: selfChanges.reason, uncertainty: selfChanges.uncertainty }).from(selfChanges).where(eq(selfChanges.agentId, agentId)).orderBy(desc(selfChanges.occurredAt), desc(selfChanges.id)).limit(1))[0];
    const suppliedEpisodes = input.emotionEpisodeViews ?? (input.emotionEpisodes === undefined ? undefined : input.emotionEpisodes.filter(({ status }) => status === "active" || status === "residual").slice(0, 12).map(toEmotionEpisodeView));
    const emotionEpisodes = suppliedEpisodes ?? (await new PostgresEmotionEpisodeRepository({ db: this.database.db }).listAll(agentId, ["active", "residual"]))
      .filter(({ status }) => status === "active" || status === "residual").slice(0, 12).map(toEmotionEpisodeView);
    const substrate = substrateView(buildAgentSubstrate(this.options.substrateProfile ?? defaultStaticSubstrateProfile, this.options.tools ?? []));
    let parentDetails: ConcernCreationContext["parentDetails"];
    if (parent !== undefined) {
      const activities = await this.database.db.select({ kind: concernActivities.kind, reason: concernActivities.reason, occurredAt: concernActivities.occurredAt, evidenceMemoryIds: concernActivities.evidenceMemoryIds }).from(concernActivities).where(eq(concernActivities.concernId, parent.id)).orderBy(desc(concernActivities.occurredAt)).limit(10);
      const evidenceIds = [...new Set(activities.flatMap((row) => Array.isArray(row.evidenceMemoryIds) ? row.evidenceMemoryIds.filter((value): value is string => typeof value === "string") : []))].slice(0, 5);
      const evidenceMemories = evidenceIds.length === 0 ? [] : await this.database.db.select({ content: memories.content }).from(memories).where(and(eq(memories.agentId, agentId), ne(memories.kind, "self-change"), inArray(memories.id, evidenceIds))).limit(5);
      parentDetails = { ...(input.previousCloseReason === undefined ? {} : { closeReason: input.previousCloseReason }), activities: activities.map((row) => ({ kind: row.kind, ...(row.reason === null ? {} : { reason: row.reason }), occurredAt: row.occurredAt.toISOString() })), evidenceMemories };
    }

    const explorationCandidates = sample(this.options.explorationDomains ?? [], this.random, 8);
    const explorationCandidateDetails = explorationCandidates.map((label) => ({ label, description: `${label}を具体的に扱う探索領域`, source: "exploration-domains" }));
    return {
      self,
      otherPersonModels,
      ...(profile === undefined || profileSubjectId === undefined ? {} : { concernFocusContext: buildConcernFocusContext(profile.profile, profile.basicGaps) }),
      recentExperiences: experiences.map(({ summary, facts }) => ({ summary, facts: stringFacts(facts) })),
      ...(backgroundExperiences.length === 0 ? {} : { backgroundExperiences }),
      ...(emotionEpisodes.length === 0 ? {} : { emotionEpisodes }),
      ...(latestDesire === undefined ? {} : { currentDesire: latestDesire }),
      memories: recentMemories,
      ...(latestSelfChange === undefined || input.trigger === "concern-formation" ? {} : { selfChange: { content: selfChangeText(latestSelfChange).slice(0, 1_200) } }),
      substrate,
      explorationCandidateDetails,
      ...(parentDetails === undefined ? {} : { parentDetails }),
      explorationCandidates
    };
  }

  async insertActive(input: { readonly agentId: string; readonly candidate: ConcernCandidate; readonly parent?: Concern; readonly policy: CreationPolicy; readonly previousCloseReason?: ConcernCloseReason; readonly eventId?: string; readonly runId?: string; readonly reflectionId?: string; readonly seenArticleSnapshotId?: string; readonly now: string }): Promise<Concern> {
    const id = randomUUID();
    const at = new Date(input.now);
    await this.database.transaction(async (transaction) => {
      await transaction.insert(concerns).values({ id, agentId: input.agentId, focus: input.candidate.focus, motiveKinds: [...input.candidate.motiveKinds], status: "active", createdAt: at, updatedAt: at });
      await transaction.insert(concernActivities).values({
        id: `creation:${input.agentId}:${id}`,
        concernId: id,
        kind: input.parent === undefined ? "created" : "derived",
        reason: input.candidate.reason,
        direction: input.policy,
        ...(input.previousCloseReason === undefined ? {} : { previousCloseReason: input.previousCloseReason }),
        ...(input.parent === undefined ? {} : { sourceConcernId: input.parent.id }),
        ...(input.eventId === undefined ? {} : { eventId: input.eventId }),
        ...(input.runId === undefined ? {} : { runId: input.runId }),
        ...(input.reflectionId === undefined ? {} : { reflectionId: input.reflectionId }),
        evidenceMemoryIds: [],
        occurredAt: at
      });
      if (input.seenArticleSnapshotId !== undefined) await transaction.insert(concernWebEvidence).values({ concernId: id, snapshotId: input.seenArticleSnapshotId, role: "seed", createdAt: at });
    });
    return { id, focus: input.candidate.focus, motiveKinds: input.candidate.motiveKinds, status: "active" };
  }

  private desireFromResult(value: unknown) {
    if (typeof value !== "object" || value === null || !("output" in value)) return undefined;
    const output = (value as { output?: { desire?: unknown } }).output;
    if (typeof output?.desire !== "object" || output.desire === null) return undefined;
    const desire = output.desire as { focus?: unknown; intention?: unknown };
    if (typeof desire.focus !== "string" || typeof desire.intention !== "string") return undefined;
    const parsed = AgentDesireSchema.safeParse({ focus: desire.focus, intention: desire.intention });
    return parsed.success ? parsed.data : undefined;
  }
}
