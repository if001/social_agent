import { z } from "zod";

import type { ConversationMode, DomainEvent } from "../domain/contracts.js";
import { ConversationModeSchema } from "../domain/contracts.js";
import type { ConversationMemoryContext } from "./conversation-memory-context.js";
import type { ObservationGateInput } from "./observation-gate.js";

export const ConversationGoalSchema = z.object({
  mode: ConversationModeSchema.describe("会話の向き。inquiry=確かめる、share=伝える、play=遊ぶ、know-peer=相手を知る"),
  goal: z.string().trim().min(1).max(400).describe("この会話で自分が知りたい、確かめたい、伝えたい、又は変えたい具体的な目的。返信、礼儀、会話の継続そのものを目的にしない")
}).strict();
export type ConversationGoal = z.infer<typeof ConversationGoalSchema>;

export interface ConversationGoalContextLoader {
  load(event: DomainEvent, signal: AbortSignal): Promise<ObservationGateInput>;
}

export interface ConversationGoalModel {
  compose(input: ObservationGateInput, reason: string, signal: AbortSignal): Promise<ConversationGoal>;
}
export type ConversationGoalCompositionAudit = { readonly source: "observed" | "direct" | "peer-initiation"; readonly input?: ObservationGateInput; readonly reason: string; readonly goal?: string; readonly mode?: ConversationMode; readonly modelCalls: number; readonly retrievalCount: number; readonly failureReason?: string };

/** Creates a short-lived, agent-owned Conversation Goal before Agent Core. */
export class ConversationGoalComposer {
  constructor(private readonly context: ConversationGoalContextLoader, private readonly model: ConversationGoalModel, private readonly memoryContext?: ConversationMemoryContext) {}

  async compose(event: DomainEvent, reason: string, signal: AbortSignal): Promise<ConversationGoal> {
    return this.composeInput(await this.context.load(event, signal), reason, signal, event.agentId);
  }

  async composeInput(input: ObservationGateInput, reason: string, signal: AbortSignal, agentId?: string): Promise<ConversationGoal> {
    const enriched = this.memoryContext === undefined || agentId === undefined ? input : await this.memoryContext.enrich(agentId, input, reason, signal);
    return ConversationGoalSchema.parse(await this.model.compose(enriched, reason, signal));
  }

  async composeAudited(event: DomainEvent, source: ConversationGoalCompositionAudit["source"], reason: string, signal: AbortSignal): Promise<{ readonly goal?: ConversationGoal; readonly audit: ConversationGoalCompositionAudit }> {
    let input: ObservationGateInput;
    try { input = await this.context.load(event, signal); }
    catch (error) { return { audit: { source, reason, modelCalls: 0, retrievalCount: 0, failureReason: error instanceof Error ? error.message.slice(0, 1_000) : String(error).slice(0, 1_000) } }; }
    try {
      const enriched = this.memoryContext === undefined ? input : await this.memoryContext.enrich(event.agentId, input, reason, signal);
      const goal = ConversationGoalSchema.parse(await this.model.compose(enriched, reason, signal));
      return { goal, audit: { source, input: enriched, reason, goal: goal.goal, mode: goal.mode, modelCalls: 1, retrievalCount: enriched.memories.length } };
    }
    catch (error) { return { audit: { source, input, reason, modelCalls: 1, retrievalCount: 0, failureReason: error instanceof Error ? error.message.slice(0, 1_000) : String(error).slice(0, 1_000) } }; }
  }
}
