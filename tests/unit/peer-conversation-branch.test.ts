import { describe, expect, it } from "vitest";

import { decidePeerConversationBranch } from "../../src/application/peer-conversation-branch.js";

describe("peer conversation branch", () => {
  it("AC-33, FR-125: starts a new Conversation when no reply target Conversation exists", () => {
    expect(decidePeerConversationBranch({ activePeerConversationCount: 0, maxActive: 1 })).toBe("new");
  });

  it("AC-33, FR-125: continues a Conversation when a participant replies to its last message", () => {
    expect(decidePeerConversationBranch({ targetConversationStatus: "active", participantReply: true, targetIsLastMessage: true, activePeerConversationCount: 1, maxActive: 1 })).toBe("continue");
  });

  it("AC-33, FR-125: blocks a participant who replies to a non-last message", () => {
    expect(decidePeerConversationBranch({ targetConversationStatus: "active", participantReply: true, targetIsLastMessage: false, activePeerConversationCount: 1, maxActive: 5 })).toBe("blocked");
  });

  it("AC-33, FR-125: allows a third party to start a new Conversation from the last message", () => {
    expect(decidePeerConversationBranch({ targetConversationStatus: "active", participantReply: false, targetIsLastMessage: true, activePeerConversationCount: 1, maxActive: 2 })).toBe("new");
  });

  it("AC-33, FR-125: blocks a third party who replies to a non-last message", () => {
    expect(decidePeerConversationBranch({ targetConversationStatus: "active", participantReply: false, targetIsLastMessage: false, activePeerConversationCount: 1, maxActive: 5 })).toBe("blocked");
  });

  it("AC-33, FR-125: blocks replies to an inactive Conversation", () => {
    expect(decidePeerConversationBranch({ targetConversationStatus: "inactive", participantReply: false, targetIsLastMessage: true, activePeerConversationCount: 0, maxActive: 5 })).toBe("blocked");
  });

  it("AC-33, FR-125: lets a human participant continue a non-last message of an inactive Conversation", () => {
    expect(decidePeerConversationBranch({ targetConversationStatus: "inactive", participantReply: true, targetIsLastMessage: false, humanReplyContinuesConversation: true, activePeerConversationCount: 0, maxActive: 5 })).toBe("continue");
  });

  it("AC-33, FR-125: lets a human third party start from a non-last message of an inactive Conversation", () => {
    expect(decidePeerConversationBranch({ targetConversationStatus: "inactive", participantReply: false, targetIsLastMessage: false, humanReplyStartsConversation: true, activePeerConversationCount: 0, maxActive: 5 })).toBe("new");
  });

  it("AC-33, FR-125: allows a second active Conversation for the same pair when capacity remains", () => {
    expect(decidePeerConversationBranch({ activePeerConversationCount: 1, maxActive: 2 })).toBe("new");
  });

  it("AC-33, FR-125: blocks a new Conversation when the configured capacity is full", () => {
    expect(decidePeerConversationBranch({ activePeerConversationCount: 2, maxActive: 2 })).toBe("blocked");
  });

  it("AC-33, FR-125: blocks a third party's new Conversation when capacity is full", () => {
    expect(decidePeerConversationBranch({ targetConversationStatus: "active", participantReply: false, targetIsLastMessage: true, activePeerConversationCount: 2, maxActive: 2 })).toBe("blocked");
  });

  it("CT-10, AC-33, FR-125: blocks a third-party branch when the new pair does not contain this Agent", () => {
    expect(decidePeerConversationBranch({ targetConversationStatus: "active", participantReply: false, targetIsLastMessage: true, pairContainsCurrentAgent: false, activePeerConversationCount: 1, maxActive: 2 })).toBe("blocked");
  });
});
