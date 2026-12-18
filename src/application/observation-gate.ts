import { z } from "zod";

import type { DomainEvent } from "../domain/contracts.js";

export type RecentInteraction = {
  /** `counterpart` is a received social message; `self` is a committed reply. */
  readonly speaker: "counterpart" | "self";
  readonly content: string;
};

export const ObservationGateDecisionSchema = z.discriminatedUnion("decision", [
  z.object({
    decision: z.literal("ignore").describe("具体的な発話動機がないため通常Agent Loopへ渡さない"),
    reason: z.string().trim().min(1).max(240).describe("投稿を今は扱わない短い理由。ignoreでも必須で、会話Goalは出さない")
  }).strict(),
  z.object({
    decision: z.literal("engage").describe("具体的な認知価値があり通常Agent Loopへ渡す"),
    reason: z.string().min(1).max(240).describe("投稿の何が、今の自分を話しかける方向へ動かしたか。会話Goalや配送先は決めない")
  }).strict()
]);
export type ObservationGateDecision = z.infer<typeof ObservationGateDecisionSchema>;

export type SocialAddressee = "self" | "user" | "peer" | "channel" | "unknown";
export type SocialReplyTo = { readonly speakerName: string; readonly addressedTo: SocialAddressee };
export type ObservationGateInput = {
  readonly text: string;
  readonly peerName: string;
  /** Compact current self-view; it is not a biography or a persistent identifier. */
  readonly self: { readonly character: string; readonly values: string; readonly communicationStyle: string; readonly boundaries: string };
  /** Current compact emotion episodes, not a requested response or plan. */
  readonly emotions: readonly string[];
  readonly peerPersonModel?: string;
  readonly concerns: readonly string[];
  readonly addressedTo?: SocialAddressee;
  readonly replyTo?: SocialReplyTo;
  readonly activeConcern?: { readonly focus: string; readonly motiveKinds: readonly string[]; readonly evidence: readonly string[] };
  readonly memories: readonly string[];
  /** A small, chronological interaction window for this counterpart only.
   * It intentionally excludes Tool activity, results, Goal records, and
   * internal decisions. Durable cross-conversation meaning remains Memory. */
  readonly recentInteractions?: readonly RecentInteraction[];
};

export interface ObservationGateModel {
  decide(input: ObservationGateInput, signal: AbortSignal): Promise<ObservationGateDecision>;
}

export interface ObservationGateContextLoader {
  load(event: DomainEvent, signal: AbortSignal): Promise<ObservationGateInput>;
}

export type ObservationGateAudit = ObservationGateDecision & {
  /** Exact bounded, ID-free model view used for this classification, when loading it succeeded. */
  readonly input?: ObservationGateInput;
  readonly modelCalls: number;
  readonly retrievalCount: number;
  readonly failureReason?: string;
};

/**
 * The Gate is deliberately not an Agent Core. It has no tools, no continuation,
 * and no authority to change persistent state; it only decides whether an
 * observed peer post deserves a normal social Event run.
 */
export class ObservationGate {
  constructor(private readonly context: ObservationGateContextLoader, private readonly model: ObservationGateModel) {}

  async decide(event: DomainEvent, signal: AbortSignal): Promise<ObservationGateAudit> {
    let input: ObservationGateInput;
    try {
      input = await this.context.load(event, signal);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      // A non-mentioned peer post has no response obligation.  On a Gate
      // failure, do not turn an optional observation into an Agent Core run.
      return { decision: "ignore", reason: "Gateを判定できなかったため観測だけを記録する", modelCalls: 0, retrievalCount: 0, failureReason: message.slice(0, 1_000) };
    }
    try {
      const decision = ObservationGateDecisionSchema.parse(await this.model.decide(input, signal));
      return { ...decision, input, modelCalls: 1, retrievalCount: 1 };
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      return { decision: "ignore", reason: "Gateを判定できなかったため観測だけを記録する", input, modelCalls: 1, retrievalCount: 1, failureReason: message.slice(0, 1_000) };
    }
  }
}
