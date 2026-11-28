import { and, desc, eq, isNotNull } from "drizzle-orm";

import type { ObservationGateContextLoader, ObservationGateInput } from "../../application/observation-gate.js";
import type { RetrievalService } from "../../application/ports.js";
import { DomainError, MoodSchema, type DomainEvent } from "../../domain/contracts.js";
import type { RuntimeDatabase } from "./runtime-database.js";
import { agentRuns, agentStates, events, eventSubjects } from "./schema.js";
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
    const [state, currentConcerns, retrievedMemories, priorInteractions] = await Promise.all([
      this.database.db.select({ disposition: agentStates.disposition, selfStory: agentStates.selfStory, mood: agentStates.moodVector, relationships: agentStates.relationships }).from(agentStates).where(eq(agentStates.agentId, event.agentId)).limit(1),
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
    const subjectId = typeof event.payload.subjectId === "string" ? event.payload.subjectId : undefined;
    const relationship = Array.isArray(currentState.relationships) && subjectId !== undefined
      ? currentState.relationships.filter((item): item is Record<string, unknown> => typeof item === "object" && item !== null).find((item) => item.subjectId === subjectId && typeof item.description === "string")?.description as string | undefined
      : undefined;
    const rawConcerns: unknown = currentConcerns;
    const concerns = Array.isArray(rawConcerns) ? rawConcerns.filter((item: unknown): item is { status: "active"; focus: string } => typeof item === "object" && item !== null && "status" in item && item.status === "active" && "focus" in item && typeof item.focus === "string").slice(0, 3).map((item) => bounded(item.focus, 240)) : [];
    const memories = retrievedMemories.map((item) => bounded(item.content, 320));
    const recentInteractions = priorInteractions.reverse().flatMap(({ observation, result }) => {
      const counterpart = eventText(observation);
      const self = responseText(result);
      return [
        ...(counterpart === undefined || counterpart.trim() === "" ? [] : [{ speaker: "counterpart" as const, content: bounded(counterpart, 240) }]),
        ...(self === undefined || self.trim() === "" ? [] : [{ speaker: "self" as const, content: bounded(self, 240) }])
      ];
    }).slice(-4);
    return { text: bounded(text, 1_200), peerName: bounded(peerName, 120), self: { disposition: bounded(currentState.disposition, 240), story: bounded(currentState.selfStory, 320) }, mood: MoodSchema.parse(currentState.mood), ...(relationship === undefined ? {} : { relationship: bounded(relationship, 400) }), concerns: strings(concerns, 3), memories, recentInteractions };
  }
}
