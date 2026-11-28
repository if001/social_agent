import { z } from "zod";

import type { AgentAction, AgentCoreInput } from "../domain/contracts.js";

export const ConversationTransitionSchema = z.enum(["continue", "complete", "abandon"]);
export type ConversationTransition = z.infer<typeof ConversationTransitionSchema>;

export type ConversationLifecycleInput = {
  readonly goal: string;
  readonly mode: NonNullable<AgentCoreInput["conversation"]>["mode"];
  readonly observation: string;
  readonly action: AgentAction;
};

export interface ConversationLifecycleModel {
  decide(input: ConversationLifecycleInput, signal: AbortSignal): Promise<ConversationTransition>;
}

/**
 * Immediate-commit-layer service. Failure deliberately preserves the active
 * conversation: an unavailable small model must not erase a live dialogue.
 */
export class ConversationLifecycleService {
  constructor(private readonly model: ConversationLifecycleModel) {}

  async transition(input: ConversationLifecycleInput, signal: AbortSignal): Promise<ConversationTransition> {
    try { return ConversationTransitionSchema.parse(await this.model.decide(input, signal)); }
    catch { return "continue"; }
  }
}
