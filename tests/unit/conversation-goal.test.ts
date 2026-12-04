import { describe, expect, it } from "vitest";

import { ConversationGoalComposer } from "../../src/application/conversation-goal.js";
import { ConversationMemoryContext } from "../../src/application/conversation-memory-context.js";
import { conversationGoalPayload, conversationGoalSystemPrompt } from "../../src/infrastructure/agent/conversation-goal-model.js";
import { ConversationGoalSchema } from "../../src/application/conversation-goal.js";
import type { DomainEvent } from "../../src/domain/contracts.js";

const event: DomainEvent = { id: "message-1", agentId: "shiro", kind: "message-received", occurredAt: "2026-11-26T00:00:00.000Z", payload: { text: "その資料の結論は逆かもしれない", senderKind: "peer", addressing: "direct", peerName: "aka" } };

describe("ConversationGoalComposer", () => {
  it("creates a goal before Agent Core from an agent-owned reason, not an answer", async () => {
    const composer = new ConversationGoalComposer({ load: () => Promise.resolve({ text: "その資料の結論は逆かもしれない", peerName: "aka", self: { disposition: "食い違いを放っておけない", story: "検証の穴を拾う" }, mood: { updatedAt: "2026-01-01T00:00:00.000Z", levels: {} }, concerns: [], memories: [] }) }, { compose: (_input, reason) => {
      expect(reason).toContain("直接話しかけられた");
      return Promise.resolve({ mode: "inquiry", goal: "資料の結論を分けた根拠を確かめる" });
    } });
    await expect(composer.compose(event, "相手から直接話しかけられたため、自分がこの会話で得たいことを定める", new AbortController().signal)).resolves.toEqual({ mode: "inquiry", goal: "資料の結論を分けた根拠を確かめる" });
  });

  it("does not let the goal model choose delivery or an answer", () => {
    expect(conversationGoalSystemPrompt).toContain("応答本文や配送先は作らない");
    expect(conversationGoalSystemPrompt).toContain("返信すること、礼儀");
  });

  it("FR-94: offers inquiry, share, play and know-peer as legitimate goals", () => {
    for (const phrase of ["inquiry", "share", "play", "know-peer", "この人がどんな人か", "具体的な遊び"]) {
      expect(conversationGoalSystemPrompt).toContain(phrase);
    }
  });

  it("FR-94: passes relationship, mood and Memory context to the Goal Composer", () => {
    const payload = conversationGoalPayload({
      text: "シロが変な映像を見つけた",
      peerName: "シロ",
      self: { disposition: "遊びたい", story: "まだ知らないことが多い" },
      mood: { updatedAt: "2026-01-01T00:00:00.000Z", levels: { curiosity: 6 } },
      relationship: "遊びと競争の相手",
      concerns: ["変な発見を集めたい"],
      memories: ["前に一緒に奇妙なページを探した"]
    }, "投稿が気になった");
    expect(payload.relationship).toBe("遊びと競争の相手");
    expect(payload.mood).toEqual({ updatedAt: "2026-01-01T00:00:00.000Z", levels: { curiosity: 6 } });
    expect(payload.memories).toEqual(["前に一緒に奇妙なページを探した"]);
  });

  it("FR-94: passes the active Concern and requires a concrete Goal", () => {
    const payload = conversationGoalPayload({
      text: "その資料の結論は逆かもしれない",
      peerName: "aka",
      self: { disposition: "食い違いを放っておけない", story: "検証の穴を拾う" },
      mood: { updatedAt: "2026-01-01T00:00:00.000Z", levels: {} },
      concerns: ["資料の結論の根拠"],
      activeConcern: { focus: "資料の結論の根拠", motiveKinds: ["verification"], evidence: ["表2の条件"] },
      memories: ["前回は表2の条件を確認した"]
    }, "根拠を確かめたい");
    expect(payload.activeConcern).toEqual({ focus: "資料の結論の根拠", motiveKinds: ["verification"], evidence: ["表2の条件"] });
    for (const phrase of ["具体的な対象", "確かめる・比べる・聞く", "「深める」「考える」", "略語・造語"]) expect(conversationGoalSystemPrompt).toContain(phrase);
  });

  it("FR-94: passes the active Concern and requires a concrete Goal", () => {
    const payload = conversationGoalPayload({
      text: "その資料の結論は逆かもしれない",
      peerName: "aka",
      self: { disposition: "食い違いを放っておけない", story: "検証の穴を拾う" },
      mood: { updatedAt: "2026-01-01T00:00:00.000Z", levels: {} },
      concerns: ["資料の結論の根拠"],
      activeConcern: { focus: "資料の結論の根拠", motiveKinds: ["verification"], evidence: ["表2の条件"] },
      memories: ["前回は表2の条件を確認した"]
    }, "根拠を確かめたい");
    expect(payload.activeConcern).toEqual({ focus: "資料の結論の根拠", motiveKinds: ["verification"], evidence: ["表2の条件"] });
    for (const phrase of ["具体的な対象", "確かめる・比べる・聞く", "「深める」「考える」", "略語・造語"]) expect(conversationGoalSystemPrompt).toContain(phrase);
  });

  it("FR-94: rejects an abstract-only Goal", () => {
    expect(ConversationGoalSchema.safeParse({ mode: "inquiry", goal: "関係性のあり方" }).success).toBe(false);
    expect(ConversationGoalSchema.safeParse({ mode: "inquiry", goal: "表2の条件を確かめる" }).success).toBe(true);
  });

  it("FR-13, FR-94: repairs one failed structured Goal with the same input before giving up", async () => {
    let calls = 0;
    const composer = new ConversationGoalComposer({ load: () => Promise.resolve({ text: "その資料の結論は逆かもしれない", peerName: "aka", self: { disposition: "食い違いを放っておけない", story: "検証の穴を拾う" }, mood: { updatedAt: "2026-01-01T00:00:00.000Z", levels: {} }, concerns: [], memories: [] }) }, {
      compose: () => { calls += 1; return Promise.reject(new Error("goal must have mode")); },
      repair: (_input, _reason, issue) => { calls += 1; expect(issue).toContain("mode"); return Promise.resolve({ mode: "inquiry" as const, goal: "資料の結論を分けた根拠を確かめる" }); }
    });

    const composed = await composer.composeAudited(event, "direct", "相手から直接話しかけられたため、自分がこの会話で得たいことを定める", new AbortController().signal);
    expect(composed.goal).toEqual({ mode: "inquiry", goal: "資料の結論を分けた根拠を確かめる" });
    expect(composed.audit.modelCalls).toBe(2);
    expect(calls).toBe(2);
  });

  it("FR-94: gives the Composer retrieved Conversation Memory without rejecting a similar Goal", async () => {
    let generatedQuery = "";
    const memoryContext = new ConversationMemoryContext({
      retrieve: (request) => {
        expect(request).toMatchObject({ agentId: "shiro", query: "aka 資料 結論 根拠", scope: "conversation", limit: 3 });
        return Promise.resolve([{ id: "memory-1", source: "conversation", kind: "episodic", content: "akaとは資料の結論と根拠の食い違いを以前も話した", occurredAt: "2026-11-26T00:00:00.000Z", matchedBy: ["vector"], finalRank: 1 }]);
      }
    }, {
      query: () => { generatedQuery = "aka 資料 結論 根拠"; return Promise.resolve({ query: generatedQuery }); }
    });
    const composer = new ConversationGoalComposer({ load: () => Promise.resolve({ text: "その資料の結論は逆かもしれない", peerName: "aka", self: { disposition: "食い違いを放っておけない", story: "検証の穴を拾う" }, mood: { updatedAt: "2026-01-01T00:00:00.000Z", levels: {} }, concerns: [], memories: [], recentInteractions: [{ speaker: "counterpart", content: "表2の条件を見比べたい" }, { speaker: "self", content: "ぼくもその差を気にしていた" }] }) }, {
      compose: (input) => {
        expect(input.memories).toEqual(["akaとは資料の結論と根拠の食い違いを以前も話した"]);
        expect(input.recentInteractions).toEqual([{ speaker: "counterpart", content: "表2の条件を見比べたい" }, { speaker: "self", content: "ぼくもその差を気にしていた" }]);
        // The Composer, not a Runtime similarity guard, remains free to form
        // the same concrete goal when the recalled experience warrants it.
        return Promise.resolve({ mode: "inquiry", goal: "資料の結論を分けた根拠を確かめる" });
      }
    }, memoryContext);

    await expect(composer.compose(event, "相手から直接話しかけられたため、自分がこの会話で得たいことを定める", new AbortController().signal)).resolves.toEqual({ mode: "inquiry", goal: "資料の結論を分けた根拠を確かめる" });
    expect(generatedQuery).toBe("aka 資料 結論 根拠");
  });
  it("FR-94: rejects a Goal over 80 characters and repairs it", async () => {
    let calls = 0;
    const composer = new ConversationGoalComposer({ load: () => Promise.resolve({ text: "その資料の結論は逆かもしれない", peerName: "aka", self: { disposition: "食い違いを放っておけない", story: "検証の穴を拾う" }, mood: { updatedAt: "2026-01-01T00:00:00.000Z", levels: {} }, concerns: [], memories: [] }) }, {
      compose: () => { calls += 1; return Promise.resolve({ mode: "inquiry" as const, goal: "あ".repeat(81) }); },
      repair: () => { calls += 1; return Promise.resolve({ mode: "inquiry" as const, goal: "資料の結論を分けた根拠を確かめる" }); }
    });
    const composed = await composer.composeInputAudited({ text: "その資料の結論は逆かもしれない", peerName: "aka", self: { disposition: "食い違いを放っておけない", story: "検証の穴を拾う" }, mood: { updatedAt: "2026-01-01T00:00:00.000Z", levels: {} }, concerns: [], memories: [] }, "根拠を確かめたい", new AbortController().signal);
    expect(calls).toBe(2);
    expect(composed.goal).toEqual({ mode: "inquiry", goal: "資料の結論を分けた根拠を確かめる" });
  });

});