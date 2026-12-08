export type PeerConversationBranchDecision = "continue" | "new" | "blocked";

export type PeerConversationBranchInput = {
  /** The active Conversation for the same participant pair, if any. */
  readonly activeConversationId?: string;
  /**
   * Whether the incoming reply target belongs to the active Conversation.
   * undefined means the message has no reply target (a new root).
   */
  readonly repliedToActiveConversation?: boolean;
  readonly activePeerConversationCount: number;
  /** PEER_CONVERSATION_MAX_ACTIVE. undefined disables the global capacity check. */
  readonly maxActive?: number;
};

/**
 * Decides whether a peer message continues the active Conversation, starts a
 * new one, or must be ignored. The same pair can never have two active
 * Conversations; the global max only decides whether a new pair may start.
 */
export function decidePeerConversationBranch(input: PeerConversationBranchInput): PeerConversationBranchDecision {
  if (input.activeConversationId !== undefined) {
    return input.repliedToActiveConversation === true ? "continue" : "blocked";
  }
  if (input.maxActive !== undefined && input.activePeerConversationCount >= input.maxActive) return "blocked";
  return "new";
}
