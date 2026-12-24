export type PeerConversationBranchDecision = "continue" | "new" | "blocked";

export type PeerConversationBranchInput = {
  /** Status of the Conversation that owns the replied-to message. */
  readonly targetConversationStatus?: "active" | "inactive";
  /** Whether a participant's reply continues the current Agent's Conversation. */
  readonly participantReply?: boolean;
  /** Whether the replied-to message is the target Conversation's last message. */
  readonly targetIsLastMessage?: boolean;
  readonly activePeerConversationCount: number;
  /** PEER_CONVERSATION_MAX_ACTIVE. undefined disables the capacity check. */
  readonly maxActive?: number;
  /** Whether the new pair contains the Agent that is handling the event. */
  readonly pairContainsCurrentAgent?: boolean;
  /** A human participant may reply to any message and continue an inactive Conversation. */
  readonly humanReplyContinuesConversation?: boolean;
  /** A human third party may start a Conversation from the sender of any replied-to message. */
  readonly humanReplyStartsConversation?: boolean;
};

/**
 * Decides whether the incoming message continues a Conversation, starts a new
 * one, or is ignored. Without a human reply, a participant may only continue
 * at the last message and a third party may only start from a last message.
 */
export function decidePeerConversationBranch(input: PeerConversationBranchInput): PeerConversationBranchDecision {
  if (input.humanReplyContinuesConversation === true) return "continue";
  if (input.humanReplyStartsConversation === true) return "new";
  if (input.targetConversationStatus === "inactive") return "blocked";
  if (input.targetConversationStatus === "active") {
    if (input.targetIsLastMessage !== true) return "blocked";
    if (input.participantReply === true) return "continue";
    if (input.pairContainsCurrentAgent === false) return "blocked";
  }
  if (input.maxActive !== undefined && input.activePeerConversationCount >= input.maxActive) return "blocked";
  return "new";
}
