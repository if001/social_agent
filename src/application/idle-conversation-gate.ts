import { z } from "zod";

import type { AgentCoreInput } from "../domain/contracts.js";
import type { PeerCandidate } from "./peer-initiation-gate.js";

export const ResumableConversationSchema = z.object({
  peerName: z.string().trim().min(1).max(120),
  goal: z.string().trim().min(1).max(400),
  mode: z.enum(["inquiry", "share", "play", "know-peer"]),
  lastInbound: z.string().max(400),
  lastOutbound: z.string().max(400),
  lastActivityAt: z.string(),
  remainingTurns: z.number().int().nonnegative(),
  burstRemaining: z.number().int().nonnegative(),
  cooldownUntil: z.string().optional(),
  burstCooldownUntil: z.string().optional(),
  replyTo: z.string().optional(),
  peerAgentId: z.string().optional(),
  /** Runtime-only Conversation identity. It must not be included in the model view. */
  conversationId: z.string().trim().min(1).optional()
}).strict();
export type ResumableConversation = z.infer<typeof ResumableConversationSchema>;

export const IdleConversationDecisionSchema = z.discriminatedUnion("decision", [
  z.object({ decision: z.literal("ignore"), reason: z.string().trim().min(1).max(240) }).strict(),
  z.object({ decision: z.literal("initiate"), peerName: z.string().trim().min(1).max(120), reason: z.string().trim().min(1).max(240) }).strict(),
  z.object({ decision: z.literal("resume"), candidateIndex: z.number().int().positive(), reason: z.string().trim().min(1).max(240) }).strict()
]);
export type GateRecentSummary = { readonly summary: string; readonly occurredAt: string };
export interface GateRecentSummaryReader { recent(agentId: string, excludeEventId: string, limit: number): Promise<readonly GateRecentSummary[]>; }
export interface GateConversationReader {
  resumableConversations(input: { readonly agentId: string }): Promise<readonly ResumableConversation[]>;
  activePeerAgentIds(input: { readonly agentId: string }): Promise<readonly string[]>;
}

export type IdleConversationDecision = z.infer<typeof IdleConversationDecisionSchema>;
export type ConversationRouteAudit = {
  readonly decision: "ignore" | "initiate" | "resume";
  readonly candidateIndex?: number;
  readonly peerName?: string;
  readonly reason: string;
  readonly modelCalls: number;
  readonly retrievalCount: number;
  readonly failureReason?: string;
};

export interface IdleConversationModel {
  decide(input: AgentCoreInput, candidates: readonly ResumableConversation[], peers: readonly { readonly displayName: string }[], recentSummaries: readonly GateRecentSummary[], signal: AbortSignal): Promise<IdleConversationDecision>;
}

export type IdleConversationGateResult = {
  readonly decision: IdleConversationDecision;
  readonly candidate?: ResumableConversation;
  readonly peer?: PeerCandidate;
};

/** Idle-only preflight. It never sends and never exposes IDs to the model. */
export class IdleConversationGate {
  constructor(private readonly model: IdleConversationModel, private readonly summaries: GateRecentSummaryReader = { recent: () => Promise.resolve([]) }, private readonly conversations: GateConversationReader = { resumableConversations: () => Promise.resolve([]), activePeerAgentIds: () => Promise.resolve([]) }) {}
  async decide(input: AgentCoreInput, peers: readonly PeerCandidate[], signal: AbortSignal): Promise<IdleConversationGateResult> {
    const [recentSummaries, candidates, activePeerIds] = await Promise.all([this.summaries.recent(input.run.agentId, input.run.eventId, 4), this.conversations.resumableConversations({ agentId: input.run.agentId }), this.conversations.activePeerAgentIds({ agentId: input.run.agentId })]);
    const availablePeers = peers.filter(({ agentId }) => !activePeerIds.includes(agentId));
    const views = candidates.map((candidate) => ({ peerName: peers.find(({ agentId }) => agentId === candidate.peerAgentId)?.displayName ?? candidate.peerName, goal: candidate.goal, mode: candidate.mode, lastInbound: candidate.lastInbound, lastOutbound: candidate.lastOutbound, lastActivityAt: candidate.lastActivityAt, remainingTurns: candidate.remainingTurns, burstRemaining: candidate.burstRemaining, ...(candidate.cooldownUntil === undefined ? {} : { cooldownUntil: candidate.cooldownUntil }), ...(candidate.burstCooldownUntil === undefined ? {} : { burstCooldownUntil: candidate.burstCooldownUntil }) }));
    const decision = IdleConversationDecisionSchema.parse(await this.model.decide(input, views, availablePeers.map(({ displayName }) => ({ displayName })), recentSummaries, signal));
    if (decision.decision === "resume") {
      const candidate = candidates[decision.candidateIndex - 1];
      return candidate === undefined ? { decision: { decision: "ignore", reason: "resume候補のindexを解決できなかった" } } : { decision, candidate };
    }
    if (decision.decision === "initiate") {
      const matches = availablePeers.filter(({ displayName }) => displayName.normalize("NFKC").toLocaleLowerCase("ja") === decision.peerName.normalize("NFKC").toLocaleLowerCase("ja"));
      const peer = matches[0];
      return matches.length === 1 && peer !== undefined ? { decision, peer } : { decision: { decision: "ignore", reason: "allowlist peerを一意に解決できなかった" } };
    }
    return { decision };
  }
}
