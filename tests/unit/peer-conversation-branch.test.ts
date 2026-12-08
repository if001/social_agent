import { describe, expect, it } from "vitest";

import { decidePeerConversationBranch } from "../../src/application/peer-conversation-branch.js";

describe("peer conversation branch", () => {
  it("starts A-B when no conversation is active", () => {
    expect(decidePeerConversationBranch({ activePeerConversationCount: 0, maxActive: 1 })).toBe("new");
  });

  it("continues A-B when the reply target belongs to the active conversation", () => {
    expect(decidePeerConversationBranch({ activeConversationId: "b", repliedToActiveConversation: true, activePeerConversationCount: 1, maxActive: 1 })).toBe("continue");
  });

  it("blocks C when B is active and C targets another branch", () => {
    expect(decidePeerConversationBranch({ activeConversationId: "b", repliedToActiveConversation: false, activePeerConversationCount: 1, maxActive: 3 })).toBe("blocked");
  });

  it("blocks D when A-B already has an active conversation", () => {
    expect(decidePeerConversationBranch({ activeConversationId: "b", activePeerConversationCount: 1, maxActive: 2 })).toBe("blocked");
  });

  it("allows a new A-B conversation when another pair is active and capacity remains", () => {
    expect(decidePeerConversationBranch({ activePeerConversationCount: 1, maxActive: 2 })).toBe("new");
  });

  it("blocks a new A-B conversation when the global capacity is full", () => {
    expect(decidePeerConversationBranch({ activePeerConversationCount: 2, maxActive: 2 })).toBe("blocked");
  });

  it("does not allow a second active conversation for the same pair even with capacity", () => {
    expect(decidePeerConversationBranch({ activeConversationId: "b", repliedToActiveConversation: false, activePeerConversationCount: 1, maxActive: 5 })).toBe("blocked");
  });
});
