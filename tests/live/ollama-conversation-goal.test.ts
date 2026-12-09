import { loadConfig } from "../../src/config/config.js";
import { createOllamaConversationGoalModel } from "../../src/infrastructure/agent/conversation-goal-model.js";

const input = {
  text: "その実験、比較条件を一つ外すと結論が逆になる気がする。どこまで確かめた？",
  peerName: "aka",
  self: { disposition: "食い違いを放っておけない", story: "検証の穴を拾うのが好きだ" },
  mood: { updatedAt: "2026-11-29T00:00:00.000Z", levels: { curiosity: 0.7 } },
  concerns: ["比較条件の差が結論をどう変えるか確かめたい"],
  memories: ["akaとは以前、比較条件の抜けを話した"],
} as const;

describe("live Ollama Conversation Goal", () => {
  it("FR-13, FR-94: function calling returns a valid Goal for compose and repair", async () => {
    const model = createOllamaConversationGoalModel((await loadConfig()).auxChat);
    const signal = AbortSignal.timeout(300_000);
    await expect(model.compose(input, "相手の投稿の条件差が気になった", signal)).resolves.toMatchObject({ mode: expect.stringMatching(/^(inquiry|share|play|know-peer)$/), goal: expect.any(String) });
    await expect(model.repair!(input, "相手の投稿の条件差が気になった", "previous output was invalid", signal)).resolves.toMatchObject({ mode: expect.stringMatching(/^(inquiry|share|play|know-peer)$/), goal: expect.any(String) });
  }, 310_000);
});
