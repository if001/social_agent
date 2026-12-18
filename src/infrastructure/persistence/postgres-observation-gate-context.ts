import { and, desc, eq, inArray, isNotNull } from "drizzle-orm";

import type { ObservationGateContextLoader, ObservationGateInput } from "../../application/observation-gate.js";
import type { RetrievalService } from "../../application/ports.js";
import { DomainError, type DomainEvent } from "../../domain/contracts.js";
import { toEmotionEpisodeView, describeEmotionEpisodeView } from "../../domain/emotion.js";
import { PostgresEmotionEpisodeRepository } from "./postgres-emotion-episode.js";
import { describePersonModel } from "../../application/other-person-model.js";
import type { RuntimeDatabase } from "./runtime-database.js";
import { agentRuns, agentStates, concernActivities, conversationMessages, conversations, events, eventSubjects, memories as memoriesTable, personModelAspects, personModels } from "./schema.js";
import { ConcernRepository } from "./concern-repository.js";

const bounded = (value: string, limit: number): string => value.length <= limit ? value : `${value.slice(0, limit)}…`;
const strings = (value: unknown, limit: number): readonly string[] => Array.isArray(value) ? value.filter((item): item is string => typeof item === "string" && item.trim() !== "").slice(0, limit).map((item) => bounded(item, 240)) : [];
const eventText = (observation: unknown): string | undefined => {
  if (typeof observation !== "object" || observation === null) return undefined;
  const value = observation as Record<string, unknown>;
  const content = typeof value.content === "object" && value.content !== null ? value.content as Record<string, unknown> : undefined;
  if (typeof content?.text === "string") return content.text;
  return typeof value.summary === "string" ? value.summary : undefined;
};
const responseText = (value: unknown): string | undefined => {
  if (typeof value !== "object" || value === null) return undefined;
  const output = (value as Record<string, unknown>).output;
  if (typeof output !== "object" || output === null) return undefined;
  const action = (output as Record<string, unknown>).action;
  return typeof action === "object" && action !== null && (action as Record<string, unknown>).type === "respond" && typeof (action as Record<string, unknown>).content === "string"
    ? (action as Record<string, unknown>).content as string
    : undefined;
};
export class PostgresObservationGateContext implements ObservationGateContextLoader {
  constructor(private readonly database: RuntimeDatabase, private readonly retrieval: RetrievalService) {}

  async load(event: DomainEvent, signal: AbortSignal): Promise<ObservationGateInput> {
    signal.throwIfAborted();
    if (event.kind !== "message-received" || (event.payload.senderKind !== "peer" && event.payload.senderKind !== "human")) throw new DomainError("VALIDATION", "Conversation context accepts social messages only");
    const text = typeof event.payload.text === "string" ? event.payload.text : undefined;
    const peerName = typeof event.payload.peerName === "string" ? event.payload.peerName : event.payload.senderKind === "human" ? "ユーザー" : undefined;
    if (text === undefined || peerName === undefined) throw new DomainError("VALIDATION", "Observed peer Event requires text and peerName");
    const subjectId = typeof event.payload.subjectId === "string" ? event.payload.subjectId : undefined;
    const [state, emotionEpisodes, selfAspects, subjectAspects, currentConcerns, retrievedMemories, priorInteractions] = await Promise.all([
      this.database.db.select({ version: agentStates.version }).from(agentStates).where(eq(agentStates.agentId, event.agentId)).limit(1),
      new PostgresEmotionEpisodeRepository({ db: this.database.db }).list(event.agentId, ["active", "residual"], 5),
      this.database.db.select({ aspect: personModelAspects.aspect, summary: personModelAspects.summary }).from(personModelAspects).innerJoin(personModels, eq(personModels.id, personModelAspects.personModelId)).where(and(eq(personModels.observerAgentId, event.agentId), eq(personModels.subjectId, event.agentId))),
      subjectId === undefined ? Promise.resolve([]) : this.database.db.select({ aspect: personModelAspects.aspect, summary: personModelAspects.summary }).from(personModelAspects).innerJoin(personModels, eq(personModels.id, personModelAspects.personModelId)).where(and(eq(personModels.observerAgentId, event.agentId), eq(personModels.subjectId, subjectId))),
      new ConcernRepository(this.database.db).list(event.agentId),
      this.retrieval.retrieve({ agentId: event.agentId, query: text, scope: "conversation", ...(typeof event.payload.subjectId === "string" ? { subjectIds: [event.payload.subjectId], subjectFilter: true } : {}), limit: 3 }),
      typeof event.payload.subjectId !== "string" ? Promise.resolve([]) : this.database.db.select({ observation: events.observation, result: agentRuns.result })
        .from(agentRuns)
        .innerJoin(events, and(eq(events.id, agentRuns.eventId), eq(events.agentId, agentRuns.agentId)))
        .innerJoin(eventSubjects, eq(eventSubjects.eventId, events.id))
        .where(and(eq(events.agentId, event.agentId), eq(events.kind, "message-received"), eq(events.status, "completed"), eq(eventSubjects.subjectId, event.payload.subjectId), isNotNull(agentRuns.finishedAt)))
        .orderBy(desc(events.occurredAt), desc(agentRuns.startedAt)).limit(3)
    ]);
    const currentState = state[0];
    if (currentState === undefined) throw new DomainError("NOT_FOUND", `Agent state not found: ${event.agentId}`);
    const peerPersonModel = subjectAspects.length === 0 ? undefined : describePersonModel({ aspects: subjectAspects });
    const rawConcerns: unknown = currentConcerns;
    const activeConcerns = Array.isArray(rawConcerns) ? rawConcerns.filter((item: unknown): item is { id: string; status: "active"; focus: string; motiveKinds: string[] } => typeof item === "object" && item !== null && "status" in item && item.status === "active" && "focus" in item && typeof item.focus === "string") : [];
    const concerns = activeConcerns.slice(0, 3).map((item) => bounded(item.focus, 240));
    const activeConcernRow = activeConcerns[0];
    const evidenceIds = activeConcernRow === undefined ? [] : [...new Set((await this.database.db.select({ ids: concernActivities.evidenceMemoryIds }).from(concernActivities).where(eq(concernActivities.concernId, activeConcernRow.id)).orderBy(desc(concernActivities.occurredAt)).limit(10)).flatMap((row) => Array.isArray(row.ids) ? row.ids.filter((value): value is string => typeof value === "string") : []))].slice(0, 5);
    const evidence = evidenceIds.length === 0 ? [] : (await this.database.db.select({ content: memoriesTable.content }).from(memoriesTable).where(and(eq(memoriesTable.agentId, event.agentId), inArray(memoriesTable.id, evidenceIds))).limit(5)).map((row) => bounded(row.content, 320));
    const activeConcern = activeConcernRow === undefined ? undefined : { focus: bounded(activeConcernRow.focus, 240), motiveKinds: Array.isArray(activeConcernRow.motiveKinds) ? activeConcernRow.motiveKinds.slice(0, 3) : [], evidence };
    const memories = retrievedMemories.map((item) => bounded(item.content, 320));
    const eventInteractions = priorInteractions.reverse().flatMap(({ observation, result }) => {
      const counterpart = eventText(observation);
      const self = responseText(result);
      return [
        ...(counterpart === undefined || counterpart.trim() === "" ? [] : [{ speaker: "counterpart" as const, content: bounded(counterpart, 240) }]),
        ...(self === undefined || self.trim() === "" ? [] : [{ speaker: "self" as const, content: bounded(self, 240) }])
      ];
    });
    const activeConversation = subjectId === undefined ? undefined : (await this.database.db.select({ id: conversations.id }).from(conversations).where(and(eq(conversations.agentId, event.agentId), eq(conversations.status, "active"), eq(conversations.counterpartSubjectId, subjectId))).orderBy(desc(conversations.updatedAt)).limit(1))[0];
    const conversationInteractions = activeConversation === undefined ? [] : (await this.database.db.select({ direction: conversationMessages.direction, observation: events.observation, result: agentRuns.result })
      .from(conversationMessages)
      .leftJoin(events, and(eq(events.id, conversationMessages.eventId), eq(events.agentId, conversationMessages.agentId)))
      .leftJoin(agentRuns, and(eq(agentRuns.id, conversationMessages.runId), eq(agentRuns.agentId, conversationMessages.agentId)))
      .where(and(eq(conversationMessages.agentId, event.agentId), eq(conversationMessages.conversationId, activeConversation.id)))
      .orderBy(desc(conversationMessages.createdAt)).limit(8)).reverse().flatMap(({ direction, observation, result }) => {
        const content = direction === "outbound" ? responseText(result) : eventText(observation);
        return content === undefined || content.trim() === "" ? [] : [{ speaker: direction === "outbound" ? "self" as const : "counterpart" as const, content: bounded(content, 240) }];
      });
    const recentInteractions = (conversationInteractions.length > 0 ? conversationInteractions : eventInteractions).slice(-4);
    const addressedTo = typeof event.payload.addressedTo === "string" && ["self", "user", "peer", "channel", "unknown"].includes(event.payload.addressedTo) ? event.payload.addressedTo as "self" | "user" | "peer" | "channel" | "unknown" : undefined;
    const rawReplyTo = typeof event.payload.replyTo === "object" && event.payload.replyTo !== null ? event.payload.replyTo as Record<string, unknown> : undefined;
    const replyTo = rawReplyTo !== undefined && typeof rawReplyTo.speakerName === "string" && typeof rawReplyTo.addressedTo === "string" && ["self", "user", "peer", "channel", "unknown"].includes(rawReplyTo.addressedTo) ? { speakerName: bounded(rawReplyTo.speakerName, 120), addressedTo: rawReplyTo.addressedTo as "self" | "user" | "peer" | "channel" | "unknown" } : undefined;
    const selfByAspect = Object.fromEntries(selfAspects.map(({ aspect, summary }) => [aspect, summary]));
    return { text: bounded(text, 1_200), peerName: bounded(peerName, 120), self: { character: bounded(selfByAspect.character ?? "", 240), values: bounded(selfByAspect.values ?? "", 320), communicationStyle: bounded(selfByAspect.communicationStyle ?? "", 240), boundaries: bounded(selfByAspect.boundaries ?? "", 240) }, emotions: emotionEpisodes.map((episode) => describeEmotionEpisodeView(toEmotionEpisodeView(episode))), ...(peerPersonModel === undefined ? {} : { peerPersonModel: bounded(peerPersonModel, 400) }), concerns: strings(concerns, 3), ...(addressedTo === undefined ? {} : { addressedTo }), ...(replyTo === undefined ? {} : { replyTo }), ...(activeConcern === undefined ? {} : { activeConcern }), memories, recentInteractions };
  }
}
