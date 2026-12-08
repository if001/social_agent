import { describe, expect, it } from "vitest";

import { conversationThreadKey } from "../../src/infrastructure/persistence/conversation-key.js";

describe("conversationThreadKey", () => {
  it("prefers a Discord thread over its channel", () => {
    expect(conversationThreadKey({ agentId: "a", payload: { sourceType: "discord", sourceId: "channel", replyContext: { channelId: "channel", threadId: "thread" } } })).toBe("discord:thread");
  });

  it("uses the channel when no thread exists", () => {
    expect(conversationThreadKey({ agentId: "a", payload: { sourceType: "discord", replyContext: { channelId: "channel" } } })).toBe("discord:channel");
  });

  it("falls back to a stable default for events without transport identity", () => {
    expect(conversationThreadKey({ agentId: "a", payload: {} })).toBe("unknown:default");
  });
});
