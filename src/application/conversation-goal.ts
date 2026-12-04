import { z } from "zod";

import type { ConversationMode, DomainEvent } from "../domain/contracts.js";
import { ConversationModeSchema } from "../domain/contracts.js";
import type { ConversationMemoryContext } from "./conversation-memory-context.js";
import { isAbstractOnly } from "./concreteness.js";
import type { ObservationGateInput } from "./observation-gate.js";

export const ConversationGoalSchema = z.object({
  mode: ConversationModeSchema.describe("会話の向き。inquiry=確かめる、share=伝える、play=遊ぶ、know-peer=相手を知る"),
  goal: z.string().trim().min(1).max(80).describe("この会話で自分が知りたい、確かめたい、伝えたい、又は変えたい具体的な目的。1文・1目的・80文字以内。根拠、条件分岐、依頼、次の質問、複数案を含めない。返信、礼儀、会話の継続そのものを目的にしない")
}).strict().superRefine((value, context) => {
  if (isAbstractOnly(value.goal)) context.addIssue({ code: "custom", path: ["goal"], message: "goal must contain a concrete object and action, not only abstract framing" });
}).describe("会話を始める前に、Agent自身の具体的なGoalと会話の向きを一組決める");
export type ConversationGoal = z.infer<typeof ConversationGoalSchema>;

export interface ConversationGoalContextLoader {
  load(event: DomainEvent, signal: AbortSignal): Promise<ObservationGateInput>;
}

export interface ConversationGoalModel {
  compose(input: ObservationGateInput, reason: string, signal: AbortSignal): Promise<ConversationGoal>;
  /** Repair one invalid or failed structured Goal output using the same input and schema. */
  repair?(input: ObservationGateInput, reason: string, issue: string, signal: AbortSignal): Promise<ConversationGoal>;
}
export type ConversationGoalCompositionAudit = { readonly source: "observed" | "direct" | "peer-initiation" | "reused"; readonly input?: ObservationGateInput; readonly reason: string; readonly goal?: string; readonly mode?: ConversationMode; readonly modelCalls: number; readonly retrievalCount: number; readonly failureReason?: string };

/** Creates a short-lived, agent-owned Conversation Goal before Agent Core. */
export class ConversationGoalComposer {
  constructor(private readonly context: ConversationGoalContextLoader, private readonly model: ConversationGoalModel, private readonly memoryContext?: ConversationMemoryContext) {}

  async compose(event: DomainEvent, reason: string, signal: AbortSignal): Promise<ConversationGoal> {
    return this.composeInput(await this.context.load(event, signal), reason, signal, event.agentId);
  }

  async composeInput(input: ObservationGateInput, reason: string, signal: AbortSignal, agentId?: string): Promise<ConversationGoal> {
    const composed = await this.composeInputAudited(input, reason, signal, agentId);
    if (composed.goal === undefined) throw new Error(composed.failureReason ?? "Conversation Goal was not composed");
    return composed.goal;
  }

  async composeInputAudited(input: ObservationGateInput, reason: string, signal: AbortSignal, agentId?: string): Promise<{ readonly input: ObservationGateInput; readonly goal?: ConversationGoal; readonly modelCalls: number; readonly retrievalCount: number; readonly failureReason?: string }> {
    const enriched = this.memoryContext === undefined || agentId === undefined ? input : await this.memoryContext.enrich(agentId, input, reason, signal);
    const composed = await this.#composeEnriched(enriched, reason, signal);
    return { input: enriched, ...(composed.goal === undefined ? {} : { goal: composed.goal }), modelCalls: composed.modelCalls, retrievalCount: enriched.memories.length, ...(composed.failureReason === undefined ? {} : { failureReason: composed.failureReason }) };
  }

  async composeAudited(event: DomainEvent, source: ConversationGoalCompositionAudit["source"], reason: string, signal: AbortSignal): Promise<{ readonly goal?: ConversationGoal; readonly audit: ConversationGoalCompositionAudit }> {
    let input: ObservationGateInput;
    try { input = await this.context.load(event, signal); }
    catch (error) { return { audit: { source, reason, modelCalls: 0, retrievalCount: 0, failureReason: error instanceof Error ? error.message.slice(0, 1_000) : String(error).slice(0, 1_000) } }; }
    try {
      const enriched = this.memoryContext === undefined ? input : await this.memoryContext.enrich(event.agentId, input, reason, signal);
      const composed = await this.#composeEnriched(enriched, reason, signal);
      if (composed.goal !== undefined) return { goal: composed.goal, audit: { source, input: enriched, reason, goal: composed.goal.goal, mode: composed.goal.mode, modelCalls: composed.modelCalls, retrievalCount: enriched.memories.length } };
      return { audit: { source, input: enriched, reason, modelCalls: composed.modelCalls, retrievalCount: enriched.memories.length, ...(composed.failureReason === undefined ? {} : { failureReason: composed.failureReason }) } };
    }
    catch (error) { return { audit: { source, input, reason, modelCalls: 0, retrievalCount: 0, failureReason: error instanceof Error ? error.message.slice(0, 1_000) : String(error).slice(0, 1_000) } }; }
  }

  async #composeEnriched(input: ObservationGateInput, reason: string, signal: AbortSignal): Promise<{ readonly goal?: ConversationGoal; readonly modelCalls: number; readonly failureReason?: string }> {
    try {
      return { goal: ConversationGoalSchema.parse(await this.model.compose(input, reason, signal)), modelCalls: 1 };
    } catch (firstError) {
      const issue = firstError instanceof Error ? firstError.message.slice(0, 1_000) : String(firstError).slice(0, 1_000);
      try {
        const repaired = this.model.repair === undefined
          ? await this.model.compose(input, reason, signal)
          : await this.model.repair(input, reason, issue, signal);
        return { goal: ConversationGoalSchema.parse(repaired), modelCalls: 2 };
      } catch (repairError) {
        return { modelCalls: 2, failureReason: repairError instanceof Error ? repairError.message.slice(0, 1_000) : String(repairError).slice(0, 1_000) };
      }
    }
  }
}
