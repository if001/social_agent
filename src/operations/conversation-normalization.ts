export type ConversationNormalizationInput = {
  readonly id: string;
  readonly agentId: string;
  readonly status: "active" | "completed" | "abandoned";
  readonly counterpartSubjectId: string | null;
  readonly lastActivityAt: Date | null;
  readonly updatedAt: Date;
  readonly outboundTurnCount: number;
  readonly outboundMessages: number;
  readonly burstTurnCount: number;
  readonly totalMessages: number;
  readonly lastMessageAt: Date | null;
  readonly inboundCounterpartSubjectId: string | null;
  readonly burstCooldownUntil: Date | null;
  readonly abandonedReason: string | null;
  readonly completedAt: Date | null;
};

export type ConversationNormalizationDecision = {
  readonly id: string;
  readonly outboundTurnCount: number;
  readonly burstTurnCount: number;
  readonly lastActivityAt: Date;
  readonly counterpartSubjectId: string | null;
  readonly burstCooldownUntil: Date | null;
  readonly status: "active" | "completed" | "abandoned";
  readonly abandonedReason: string | null;
  readonly completedAt: Date | null;
  readonly changed: boolean;
  readonly reason: "turn_limit" | "idle_timeout" | "manual" | "counterpart_backfill" | "counter_reset" | undefined;
};

export const PEER_CONVERSATION_MAX_ACTIVE = 3;
export const PEER_CONVERSATION_MAX_TURNS = 15;
export const PEER_CONVERSATION_BURST_TURNS = 5;
export const PEER_CONVERSATION_RESUME_TTL_MS = 86_400_000;
export const PEER_CONVERSATION_BURST_COOLDOWN_MS = 1_800_000;

const isPeer = (subjectId: string | null): boolean => subjectId?.startsWith("agent:") === true;
const later = (a: Date | null, b: Date | null): Date | null => a === null ? b : b === null ? a : a.getTime() >= b.getTime() ? a : b;
const maxDate = (values: readonly (Date | null)[]): Date | null => values.reduce<Date | null>((best, value) => later(best, value), null);
const sameDate = (a: Date | null, b: Date | null): boolean => a?.getTime() === b?.getTime();

/** Pure planning step for the conversation data migration. */
export function planConversationNormalization(rows: readonly ConversationNormalizationInput[], now: Date): readonly ConversationNormalizationDecision[] {
  const decisions = rows.map((row): ConversationNormalizationDecision => {
    const lastActivityAt = maxDate([row.lastActivityAt, row.lastMessageAt]) ?? row.updatedAt;
    const counterpartSubjectId = row.counterpartSubjectId ?? row.inboundCounterpartSubjectId;
    const burstTurnCount = row.totalMessages % PEER_CONVERSATION_BURST_TURNS;
    const active = row.status === "active";
    const lastMessageAt = row.lastMessageAt ?? lastActivityAt;
    const burstCooldownUntil = active && burstTurnCount === 0 && lastMessageAt.getTime() + PEER_CONVERSATION_BURST_COOLDOWN_MS > now.getTime()
      ? new Date(lastMessageAt.getTime() + PEER_CONVERSATION_BURST_COOLDOWN_MS)
      : active ? null : row.burstCooldownUntil;
    const changed = row.outboundTurnCount !== row.outboundMessages || row.burstTurnCount !== burstTurnCount || !sameDate(row.lastActivityAt, lastActivityAt) || row.counterpartSubjectId !== counterpartSubjectId || !sameDate(row.burstCooldownUntil, burstCooldownUntil);
    return { id: row.id, outboundTurnCount: row.outboundMessages, burstTurnCount, lastActivityAt, counterpartSubjectId, burstCooldownUntil, status: row.status, abandonedReason: row.abandonedReason, completedAt: row.completedAt, changed, reason: changed ? "counter_reset" : undefined };
  });
  const byId = new Map(decisions.map((decision) => [decision.id, decision]));
  const inputById = new Map(rows.map((row) => [row.id, row]));
  const decisionFor = (id: string): ConversationNormalizationDecision => { const decision = byId.get(id); if (decision === undefined) throw new Error(`Missing decision: ${id}`); return decision; };
  const inputFor = (id: string): ConversationNormalizationInput => { const row = inputById.get(id); if (row === undefined) throw new Error(`Missing input: ${id}`); return row; };

  const abandon = (id: string, reason: "turn_limit" | "idle_timeout" | "manual"): void => {
    const decision = byId.get(id);
    if (decision === undefined || decision.status !== "active") return;
    byId.set(id, { ...decision, status: "abandoned", abandonedReason: reason, completedAt: now, changed: true, reason });
  };

  for (const row of rows) {
    if (row.status !== "active") continue;
    if (row.outboundTurnCount >= PEER_CONVERSATION_MAX_TURNS) { abandon(row.id, "turn_limit"); continue; }
    const decision = decisionFor(row.id);
    if (decision.lastActivityAt.getTime() < now.getTime() - PEER_CONVERSATION_RESUME_TTL_MS) { abandon(row.id, "idle_timeout"); continue; }
    if (decision.counterpartSubjectId === null) abandon(row.id, "manual");
  }

  const activePeer = (): ConversationNormalizationDecision[] => decisions.map((decision) => decisionFor(decision.id)).filter((decision) => decision.status === "active" && isPeer(decision.counterpartSubjectId));
  const duplicates = new Map<string, ConversationNormalizationDecision[]>();
  for (const decision of activePeer()) {
    const input = inputFor(decision.id);
    const key = `${input.agentId}\u0000${decision.counterpartSubjectId ?? ""}`;
    duplicates.set(key, [...(duplicates.get(key) ?? []), decision]);
  }
  for (const group of duplicates.values()) {
    group.sort((a, b) => b.lastActivityAt.getTime() - a.lastActivityAt.getTime() || b.id.localeCompare(a.id));
    for (const decision of group.slice(1)) abandon(decision.id, "manual");
  }

  const byAgent = new Map<string, ConversationNormalizationDecision[]>();
  for (const decision of activePeer()) {
    const agentId = inputFor(decision.id).agentId;
    byAgent.set(agentId, [...(byAgent.get(agentId) ?? []), decision]);
  }
  for (const group of byAgent.values()) {
    group.sort((a, b) => b.lastActivityAt.getTime() - a.lastActivityAt.getTime() || b.id.localeCompare(a.id));
    for (const decision of group.slice(PEER_CONVERSATION_MAX_ACTIVE)) abandon(decision.id, "manual");
  }

  return [...byId.values()];
}
