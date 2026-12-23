export type PeerConversationBranchDecision = "continue" | "new" | "blocked";

export type PeerConversationBranchInput = {
  /** Status of the Conversation that owns the replied-to message. */
  readonly targetConversationStatus?: "active" | "inactive";
  /** Whether the incoming sender is one of the target Conversation's participants. */
  readonly senderIsParticipant?: boolean;
  /** Whether the replied-to message is the target Conversation's last message. */
  readonly targetIsLastMessage?: boolean;
  readonly activePeerConversationCount: number;
  /** PEER_CONVERSATION_MAX_ACTIVE. undefined disables the capacity check. */
  readonly maxActive?: number;
  /** Whether the new pair already exists in the source Conversation's shared-message family. */
  readonly pairAlreadyInBranch?: boolean;
  /** Whether the new pair contains the Agent that is handling the event. */
  readonly pairContainsCurrentAgent?: boolean;
};

/**
 * Decides whether the incoming message continues a Conversation, starts a new
 * one, or is ignored. A participant may only continue at the last message. A
 * third party may start a new two-person Conversation from a last message.
 */
export function decidePeerConversationBranch(input: PeerConversationBranchInput): PeerConversationBranchDecision {
  if (input.targetConversationStatus === "inactive") return "blocked";
  if (input.targetConversationStatus === "active") {
    if (input.targetIsLastMessage !== true) return "blocked";
    if (input.senderIsParticipant === true) return "continue";
    if (input.pairContainsCurrentAgent === false) return "blocked";
    if (input.pairAlreadyInBranch === true) return "blocked";
  }
  if (input.maxActive !== undefined && input.activePeerConversationCount >= input.maxActive) return "blocked";
  return "new";
}
