import { describe, expect, it } from "vitest";
import { ConversationMemoryContext } from "../../src/application/conversation-memory-context.js";

const input = { text: "表2の差は変だ", peerName: "aka", self: { character: "差を追う", values: "比較が好き", communicationStyle: "", boundaries: "" }, mood: { updatedAt: "2026-01-01T00:00:00.000Z", levels: {} }, concerns: ["記録の差"], memories: [] };

describe("ConversationMemoryContext", () => {
  it("FR-94: uses the generated query with the common RetrievalService and never accesses a Conversation table", async () => {
    let query: string | undefined;
    const context = new ConversationMemoryContext({ retrieve: (request) => { query = request.query; return Promise.resolve([{ id: "memory-1", source: "conversation", kind: "episodic", content: "akaは前にも表2の条件差を疑った", occurredAt: "2026-01-01T00:00:00.000Z", matchedBy: ["keyword"], finalRank: 1 }]); } }, { query: () => Promise.resolve({ query: "表2 条件差 aka" }) });
    const enriched = await context.enrich("shiro", input, "条件差が気になる", new AbortController().signal);
    expect(query).toBe("表2 条件差 aka");
    expect(enriched.memories).toEqual(["akaは前にも表2の条件差を疑った"]);
  });
  it("FR-94: falls back without exposing query-model failure", async () => {
    let query = "";
    const context = new ConversationMemoryContext({ retrieve: (request) => { query = request.query; return Promise.resolve([]); } }, { query: () => Promise.reject(new Error("provider unavailable")) });
    await context.enrich("shiro", input, "条件差が気になる", new AbortController().signal);
    expect(query).toBe(input.text);
  });

  it("FR-94: continues without prior Conversation Memory when retrieval is temporarily unavailable", async () => {
    const context = new ConversationMemoryContext({ retrieve: () => Promise.reject(new Error("index unavailable")) }, { query: () => Promise.resolve({ query: "表2 条件差 aka" }) });
    await expect(context.enrich("shiro", input, "条件差が気になる", new AbortController().signal)).resolves.toEqual({ ...input, memories: [] });
  });
});
