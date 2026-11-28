import { describe, expect, it } from "vitest";
import { ConversationLifecycleService } from "../../src/application/conversation-lifecycle.js";

const input = { goal: "相手の反論の根拠を確かめる", mode: "inquiry" as const, observation: "資料の表2は逆ではないかと言われた", action: { type: "no-external-action" as const, reason: "今は返さない" } };

describe("ConversationLifecycleService", () => {
  it("FR-90: no-external-action alone does not mechanically close a Conversation", async () => {
    const service = new ConversationLifecycleService({ decide: () => Promise.resolve("continue") });
    await expect(service.transition(input, new AbortController().signal)).resolves.toBe("continue");
  });
  it("FR-90: preserves the Conversation on an unavailable lifecycle model", async () => {
    const service = new ConversationLifecycleService({ decide: () => Promise.reject(new Error("unavailable")) });
    await expect(service.transition(input, new AbortController().signal)).resolves.toBe("continue");
  });
});
