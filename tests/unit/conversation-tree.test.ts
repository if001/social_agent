import { describe, expect, it } from "vitest";

import { decidePeerConversationBranch } from "../../src/application/peer-conversation-branch.js";
import { conversationActiveCounts, conversationRecordTraces, conversationSummary, conversationTree, conversationTreeSummary } from "../../src/debug-ui/conversation-view.js";

let clock = 0;
const at = () => `2026-01-01T00:${String(clock++).padStart(2, "0")}:00.000Z`;
const message = (messageId: string, extra: Record<string, unknown> = {}) => ({ messageId, parentKnown: true, createdAt: at(), ...extra });

describe("Conversation Tree CT patterns", () => {
  it("AC-38, NFR-12: CT-1 joins Agent processing into one message node", () => {
    const leaf = message("M2", { parentMessageId: "M1", conversationId: "a:conv", processingAgent: "a" });
    const root = message("M1", { conversationId: "a:conv", conversationStatus: "active", conversationRootMessageId: "M1", processingAgent: "a", eventId: "event-a", runId: "run-a" });
    const forest = conversationTree([
      root,
      message("M1", { conversationId: "b:conv", conversationStatus: "active", conversationRootMessageId: "M1", processingAgent: "b", eventId: "event-b", runId: "run-b" }),
      leaf
    ]);
    expect(forest).toHaveLength(1);
    expect(forest[0]?.records).toHaveLength(2);
    expect(conversationRecordTraces(forest[0]?.records ?? [])).toEqual([
      { agentId: "a", eventId: "event-a", runId: "run-a" },
      { agentId: "b", eventId: "event-b", runId: "run-b" }
    ]);
    expect(forest[0]?.children).toHaveLength(1);
    expect(forest[0]?.records).toEqual(expect.arrayContaining([
      expect.objectContaining({ processingAgent: "a", conversationId: "a:conv" }),
      expect.objectContaining({ processingAgent: "b", conversationId: "b:conv" })
    ]));
  });

  it("AC-38, NFR-12: CT-2 shows independent roots and a parent-unknown root", () => {
    const forest = conversationTree([
      message("root-a", { createdAt: "2026-01-01T00:04:00.000Z" }),
      message("root-a-child", { parentMessageId: "root-a", createdAt: "2026-01-01T00:05:00.000Z" }),
      message("root-b", { createdAt: "2026-01-01T00:03:00.000Z" }),
      message("unknown", { parentKnown: false, parentMessageId: "missing-parent", createdAt: "2026-01-01T00:02:00.000Z" })
    ]);
    expect(forest.map((root) => root.messageId)).toEqual(["root-a", "root-b", "unknown"]);
    expect(forest.find((root) => root.messageId === "unknown")?.parentKnown).toBe(false);
  });

  it("AC-38, NFR-12: CT-3 keeps user-bot Conversations independent and out of the bot-bot active count", () => {
    const forest = conversationTree([
      message("U1", { conversationId: "a:u", conversationStatus: "active", conversationRootMessageId: "U1" }),
      message("A1", { parentMessageId: "U1", conversationId: "a:u", conversationStatus: "active" }),
      message("U3", { conversationId: "b:u", conversationStatus: "active", conversationRootMessageId: "U3" }),
      message("B1", { parentMessageId: "U3", conversationId: "b:u", conversationStatus: "active" })
    ]);
    expect(forest.map((root) => root.messageId)).toEqual(["U3", "U1"]);
    expect(conversationActiveCounts([{ status: "active", counterpart: "user-main" }, { status: "active", counterpart: "user-main" }])).toEqual({ botBot: 0, userBot: 2, other: 0 });
  });

  it("AC-38, NFR-12: CT-4 keeps two bot-bot Conversations active independently", () => {
    const forest = conversationTree([
      message("A1", { conversationId: "a:one", conversationStatus: "active", conversationRootMessageId: "A1" }),
      message("A2", { parentMessageId: "A1", conversationId: "a:one", conversationStatus: "active" }),
      message("B1", { conversationId: "a:two", conversationStatus: "active", conversationRootMessageId: "B1" }),
      message("B2", { parentMessageId: "B1", conversationId: "a:two", conversationStatus: "active" })
    ]);
    expect(forest).toHaveLength(2);
    const conversations = [
      { status: "active", counterpart: "b", responseTurns: 3, burstTurns: 2, burstCooldownUntil: "2026-01-01T00:10:00.000Z", replyCooldownUntil: "2026-01-01T00:08:00.000Z", messageCount: 4, createdAt: "2026-01-01T00:00:00.000Z", updatedAt: "2026-01-01T00:09:00.000Z" },
      { status: "active", counterpart: "b", responseTurns: 1, burstTurns: 0, messageCount: 2, createdAt: "2026-01-01T00:00:00.000Z", updatedAt: "2026-01-01T00:07:00.000Z" }
    ];
    expect(conversationActiveCounts(conversations).botBot).toBe(2);
    const summary = conversationSummary(conversations);
    expect(summary.recent[0]).toMatchObject({ responseTurns: 3, burstTurns: 2, burstCooldownUntil: "2026-01-01T00:10:00.000Z", replyCooldownUntil: "2026-01-01T00:08:00.000Z" });
    expect(summary.recent[1]).toMatchObject({ responseTurns: 1, burstTurns: 0 });
  });

  it("AC-38, NFR-12: CT-5 distinguishes a Conversation root from the reply-relation root", () => {
    const forest = conversationTree([
      message("U1", { conversationId: "ua", conversationStatus: "active", conversationRootMessageId: "U1" }),
      message("A1", { parentMessageId: "U1", conversationId: "ua", conversationStatus: "active" }),
      message("U2", { parentMessageId: "A1", conversationId: "ua", conversationStatus: "active" }),
      message("A3", { parentMessageId: "U2", conversationId: "ua", conversationStatus: "active" }),
      message("B1", { parentMessageId: "A3", conversationId: "ab", conversationStatus: "active", conversationRootMessageId: "B1" }),
      message("A2", { parentMessageId: "B1", conversationId: "ab", conversationStatus: "active" })
    ]);
    expect(forest).toHaveLength(1);
    expect(forest[0]?.messageId).toBe("U1");
    const b1 = forest[0]?.children[0]?.children[0]?.children[0]?.children[0];
    expect(b1).toMatchObject({ messageId: "B1", conversationId: "ab", conversationRootMessageId: "B1" });
    expect(forest[0]?.children[0]?.children[0]?.children[0]).toMatchObject({ messageId: "A3", conversationId: "ua" });
    expect(conversationTreeSummary([message("B1", { parentMessageId: "A3", conversationRootMessageId: "B1" })])).toEqual({ roots: 1, messages: 1, parentUnknownRoots: 1 });
  });

  it("AC-38, NFR-12: CT-6 shares one root message between two Conversations", () => {
    const forest = conversationTree([
      message("U1", { conversationId: "ua", conversationStatus: "active", conversationRootMessageId: "U1" }),
      message("U1", { conversationId: "ub", conversationStatus: "active", conversationRootMessageId: "U1" }),
      message("A1", { parentMessageId: "U1", conversationId: "ua", conversationStatus: "active" }),
      message("B1", { parentMessageId: "U1", conversationId: "ub", conversationStatus: "active" })
    ]);
    expect(forest).toHaveLength(1);
    expect(forest[0]?.records).toHaveLength(2);
    expect(new Set(forest[0]?.records.map((record) => record.conversationId))).toEqual(new Set(["ua", "ub"]));
    expect(forest[0]?.children.map((child) => child.conversationId)).toEqual(["ua", "ub"]);
  });

  it("AC-38, NFR-12: CT-7 shares the last message as root and keeps both Conversations active", () => {
    const forest = conversationTree([
      message("U1", { conversationId: "ua", conversationStatus: "active", conversationRootMessageId: "U1" }),
      message("A1", { parentMessageId: "U1", conversationId: "ua", conversationStatus: "active" }),
      message("U2", { parentMessageId: "A1", conversationId: "ua", conversationStatus: "active" }),
      message("A3", { parentMessageId: "U2", conversationId: "ua", conversationStatus: "active", conversationRootMessageId: "U1" }),
      message("A3", { conversationId: "ab", conversationStatus: "active", conversationRootMessageId: "A3" }),
      message("U4", { parentMessageId: "A3", conversationId: "ua", conversationStatus: "active" }),
      message("B1", { parentMessageId: "A3", conversationId: "ab", conversationStatus: "active" }),
      message("A5", { parentMessageId: "U4", conversationId: "ua", conversationStatus: "active" }),
      message("A4", { parentMessageId: "B1", conversationId: "ab", conversationStatus: "active" })
    ]);
    expect(forest).toHaveLength(1);
    const a3 = forest[0]?.children[0]?.children[0]?.children[0];
    expect(a3?.records).toHaveLength(2);
    expect(a3?.records).toEqual(expect.arrayContaining([
      expect.objectContaining({ conversationId: "ua", conversationRootMessageId: "U1" }),
      expect.objectContaining({ conversationId: "ab", conversationRootMessageId: "A3" })
    ]));
    expect(a3?.children.map((child) => child.conversationId)).toEqual(["ua", "ab"]);
    expect(conversationActiveCounts([{ status: "active", counterpart: "b" }, { status: "active", counterpart: "b" }])).toEqual({ botBot: 2, userBot: 0, other: 0 });
  });

  it("AC-38, NFR-12: CT-8 rejects a branch from a non-last message and continues a participant at the last message", () => {
    expect(decidePeerConversationBranch({ targetConversationStatus: "active", senderIsParticipant: true, targetIsLastMessage: false, activePeerConversationCount: 1, maxActive: 3 })).toBe("blocked");
    expect(decidePeerConversationBranch({ targetConversationStatus: "active", senderIsParticipant: false, targetIsLastMessage: false, activePeerConversationCount: 0, maxActive: 3 })).toBe("blocked");
    expect(decidePeerConversationBranch({ targetConversationStatus: "active", senderIsParticipant: true, targetIsLastMessage: true, activePeerConversationCount: 1, maxActive: 3 })).toBe("continue");
  });

  it("AC-38, NFR-12: CT-9 keeps three people in separate two-person Conversations", () => {
    const forest = conversationTree([
      message("U1", { conversationId: "ua", conversationStatus: "active", conversationRootMessageId: "U1" }),
      message("U1", { conversationId: "ub", conversationStatus: "active", conversationRootMessageId: "U1" }),
      message("A1", { parentMessageId: "U1", conversationId: "ua", conversationStatus: "active" }),
      message("B1", { parentMessageId: "U1", conversationId: "ub", conversationStatus: "active" })
    ]);
    const conversations = new Map<string, string[]>();
    for (const node of forest) for (const record of node.records) conversations.set(String(record.conversationId), [...(conversations.get(String(record.conversationId)) ?? []), String(record.messageId)]);
    expect([...conversations.keys()]).toEqual(["ua", "ub"]);
    expect(conversations.get("ua")).not.toContain("B1");
    expect(conversations.get("ub")).not.toContain("A1");
  });

  it("AC-38, NFR-12: CT-10 excludes user-bot active Conversations from the active count", () => {
    expect(conversationActiveCounts([{ status: "active", counterpart: "user-main" }, { status: "active", counterpart: "b" }])).toEqual({ botBot: 1, userBot: 1, other: 0 });
  });

  it("AC-38, NFR-12: CT-11 shows inactive Conversation history while excluding it from active count", () => {
    const forest = conversationTree([
      message("I1", { conversationId: "inactive", conversationStatus: "inactive", conversationRootMessageId: "I1" }),
      message("I2", { parentMessageId: "I1", conversationId: "inactive", conversationStatus: "inactive" }),
      message("A1", { conversationId: "active", conversationStatus: "active", conversationRootMessageId: "A1" })
    ]);
    expect(forest).toHaveLength(2);
    expect(forest.find((root) => root.messageId === "I1")?.children).toHaveLength(1);
    expect(conversationActiveCounts([{ status: "inactive", counterpart: "b" }, { status: "active", counterpart: "b" }])).toEqual({ botBot: 1, userBot: 0, other: 0 });
  });

  it("AC-38, NFR-12: CT-12 allows a third party to branch from the last message into a new Conversation", () => {
    const forest = conversationTree([
      message("A1", { conversationId: "ab", conversationStatus: "active", conversationRootMessageId: "A1" }),
      message("B1", { parentMessageId: "A1", conversationId: "ab", conversationStatus: "active" }),
      message("A2", { parentMessageId: "B1", conversationId: "ab", conversationStatus: "active" }),
      message("B2", { parentMessageId: "A2", conversationId: "ab", conversationStatus: "active" }),
      message("B2", { conversationId: "ub", conversationStatus: "active", conversationRootMessageId: "B2" }),
      message("A3", { parentMessageId: "B2", conversationId: "ab", conversationStatus: "active" }),
      message("U1", { parentMessageId: "B2", conversationId: "ub", conversationStatus: "active" })
    ]);
    expect(forest).toHaveLength(1);
    const b2 = forest[0]?.children[0]?.children[0]?.children[0];
    expect(b2?.records).toHaveLength(2);
    expect(b2?.records).toEqual(expect.arrayContaining([
      expect.objectContaining({ conversationId: "ab" }),
      expect.objectContaining({ conversationId: "ub", conversationRootMessageId: "B2" })
    ]));
    expect(b2?.children.map((child) => child.conversationId)).toEqual(["ab", "ub"]);
    expect(conversationActiveCounts([{ status: "active", counterpart: "b" }, { status: "active", counterpart: "user-main" }])).toEqual({ botBot: 1, userBot: 1, other: 0 });
  });

  it("AC-38, NFR-12: CT-13 starts a user-bot Conversation from a user reply to a bot normal message", () => {
    const before = conversationTree([message("A0")]);
    expect(before[0]?.messageId).toBe("A0");
    expect(before[0]?.conversationId).toBeUndefined();
    const forest = conversationTree([
      message("A0"),
      message("A0", { conversationId: "a:user", conversationStatus: "active", conversationRootMessageId: "A0" }),
      message("U1", { parentMessageId: "A0", conversationId: "a:user", conversationStatus: "active" }),
      message("A2", { parentMessageId: "U1", conversationId: "a:user", conversationStatus: "active" })
    ]);
    expect(forest).toHaveLength(1);
    expect(forest[0]?.messageId).toBe("A0");
    expect(forest[0]?.records).toEqual(expect.arrayContaining([expect.objectContaining({ conversationId: "a:user", conversationRootMessageId: "A0" })]));
    expect(forest[0]?.children.map((child) => child.messageId)).toEqual(["U1"]);
    expect(forest[0]?.children[0]?.children.map((child) => child.messageId)).toEqual(["A2"]);
  });

  it("AC-38, NFR-12: CT-14 starts a bot-bot Conversation from a bot normal message", () => {
    const before = conversationTree([message("A0")]);
    expect(before[0]?.conversationId).toBeUndefined();
    const forest = conversationTree([
      message("A0", { conversationId: "a:peer", conversationStatus: "active", conversationRootMessageId: "A0" }),
      message("B1", { parentMessageId: "A0", conversationId: "a:peer", conversationStatus: "active" })
    ]);
    expect(forest).toHaveLength(1);
    expect(forest[0]?.messageId).toBe("A0");
    expect(forest[0]?.children.map((child) => child.messageId)).toEqual(["B1"]);
    expect(forest[0]?.records).toEqual(expect.arrayContaining([expect.objectContaining({ conversationRootMessageId: "A0" })]));
    expect(conversationActiveCounts([{ status: "active", counterpart: "b" }])).toEqual({ botBot: 1, userBot: 0, other: 0 });
  });

  it("AC-38, NFR-12: CT-15 branches a bot-started Conversation from the last botA message into botA-botB", () => {
    const forest = conversationTree([
      message("A1", { conversationId: "ua", conversationStatus: "active", conversationRootMessageId: "A1" }),
      message("U1", { parentMessageId: "A1", conversationId: "ua", conversationStatus: "active" }),
      message("A2", { parentMessageId: "U1", conversationId: "ua", conversationStatus: "active" }),
      message("A2", { conversationId: "ab", conversationStatus: "active", conversationRootMessageId: "A2" }),
      message("U3", { parentMessageId: "A2", conversationId: "ua", conversationStatus: "active" }),
      message("A3", { parentMessageId: "U3", conversationId: "ua", conversationStatus: "active" }),
      message("B1", { parentMessageId: "A2", conversationId: "ab", conversationStatus: "active" }),
      message("A4", { parentMessageId: "B1", conversationId: "ab", conversationStatus: "active" })
    ]);
    const a2 = forest[0]?.children[0]?.children[0];
    expect(forest).toHaveLength(1);
    expect(forest[0]?.messageId).toBe("A1");
    expect(a2?.messageId).toBe("A2");
    expect(a2?.records).toHaveLength(2);
    expect(a2?.records).toEqual(expect.arrayContaining([
      expect.objectContaining({ conversationId: "ua" }),
      expect.objectContaining({ conversationId: "ab", conversationRootMessageId: "A2" })
    ]));
    expect(a2?.children.map((child) => child.messageId)).toEqual(["U3", "B1"]);
    expect(a2?.children.map((child) => child.conversationId)).toEqual(["ua", "ab"]);
    expect(a2?.children[0]?.children.map((child) => child.messageId)).toEqual(["A3"]);
    expect(a2?.children[1]?.children.map((child) => child.messageId)).toEqual(["A4"]);
    expect(conversationActiveCounts([{ status: "active", counterpart: "user-main" }, { status: "active", counterpart: "b" }])).toEqual({ botBot: 1, userBot: 1, other: 0 });
  });

  it("AC-38, NFR-12: CT-16 branches a bot-started Conversation from the last user message into user-botB", () => {
    const forest = conversationTree([
      message("A1", { conversationId: "ua", conversationStatus: "active", conversationRootMessageId: "A1" }),
      message("U1", { parentMessageId: "A1", conversationId: "ua", conversationStatus: "active" }),
      message("A2", { parentMessageId: "U1", conversationId: "ua", conversationStatus: "active" }),
      message("U3", { parentMessageId: "A2", conversationId: "ua", conversationStatus: "active" }),
      message("U3", { conversationId: "ub", conversationStatus: "active", conversationRootMessageId: "U3" }),
      message("A3", { parentMessageId: "U3", conversationId: "ua", conversationStatus: "active" }),
      message("U4", { parentMessageId: "A3", conversationId: "ua", conversationStatus: "active" }),
      message("B1", { parentMessageId: "U3", conversationId: "ub", conversationStatus: "active" }),
      message("U5", { parentMessageId: "B1", conversationId: "ub", conversationStatus: "active" })
    ]);
    const u3 = forest[0]?.children[0]?.children[0]?.children[0];
    expect(forest).toHaveLength(1);
    expect(forest[0]?.messageId).toBe("A1");
    expect(u3?.messageId).toBe("U3");
    expect(u3?.records).toHaveLength(2);
    expect(u3?.records).toEqual(expect.arrayContaining([
      expect.objectContaining({ conversationId: "ua" }),
      expect.objectContaining({ conversationId: "ub", conversationRootMessageId: "U3" })
    ]));
    expect(u3?.children).toHaveLength(2);
    expect(u3?.children).toEqual(expect.arrayContaining([
      expect.objectContaining({ messageId: "A3", conversationId: "ua" }),
      expect.objectContaining({ messageId: "B1", conversationId: "ub" })
    ]));
    expect(u3?.children.map((child) => child.conversationId)).toEqual(["ua", "ub"]);
    expect(u3?.children[0]?.children.map((child) => child.messageId)).toEqual(["U4"]);
    expect(u3?.children[1]?.children.map((child) => child.messageId)).toEqual(["U5"]);
    expect(conversationActiveCounts([{ status: "active", counterpart: "user-main" }, { status: "active", counterpart: "user-main" }])).toEqual({ botBot: 0, userBot: 2, other: 0 });
  });

  it("AC-38, NFR-12: CT-17 branches a long bot-started Conversation from its last user message into user-botB", () => {
    const forest = conversationTree([
      message("A1", { conversationId: "ua", conversationStatus: "active", conversationRootMessageId: "A1" }),
      message("U1", { parentMessageId: "A1", conversationId: "ua", conversationStatus: "active" }),
      message("A2", { parentMessageId: "U1", conversationId: "ua", conversationStatus: "active" }),
      message("U3", { parentMessageId: "A2", conversationId: "ua", conversationStatus: "active" }),
      message("A3", { parentMessageId: "U3", conversationId: "ua", conversationStatus: "active" }),
      message("U4", { parentMessageId: "A3", conversationId: "ua", conversationStatus: "active" }),
      message("U4", { conversationId: "ub", conversationStatus: "active", conversationRootMessageId: "U4" }),
      message("A5", { parentMessageId: "U4", conversationId: "ua", conversationStatus: "active" }),
      message("U6", { parentMessageId: "A5", conversationId: "ua", conversationStatus: "active" }),
      message("B1", { parentMessageId: "U4", conversationId: "ub", conversationStatus: "active" }),
      message("U5", { parentMessageId: "B1", conversationId: "ub", conversationStatus: "active" })
    ]);
    const a2 = forest[0]?.children[0]?.children[0];
    const a3 = a2?.children[0]?.children[0];
    const u4 = a3?.children[0];
    expect(forest).toHaveLength(1);
    expect(forest[0]?.messageId).toBe("A1");
    expect(u4?.messageId).toBe("U4");
    expect(u4?.records).toHaveLength(2);
    expect(u4?.records).toEqual(expect.arrayContaining([
      expect.objectContaining({ conversationId: "ua" }),
      expect.objectContaining({ conversationId: "ub", conversationRootMessageId: "U4" })
    ]));
    expect(u4?.children.map((child) => child.messageId)).toEqual(["A5", "B1"]);
    expect(u4?.children.map((child) => child.conversationId)).toEqual(["ua", "ub"]);
    expect(u4?.children[0]?.children.map((child) => child.messageId)).toEqual(["U6"]);
    expect(u4?.children[1]?.children.map((child) => child.messageId)).toEqual(["U5"]);
    expect(conversationActiveCounts([{ status: "active", counterpart: "user-main" }, { status: "active", counterpart: "user-main" }])).toEqual({ botBot: 0, userBot: 2, other: 0 });
  });

  it("AC-38, NFR-12: CT-18 starts botA-botB from B1 in user-botB without treating U3 as its root", () => {
    const forest = conversationTree([
      message("A1", { conversationId: "ua", conversationStatus: "active", conversationRootMessageId: "A1" }),
      message("U1", { parentMessageId: "A1", conversationId: "ua", conversationStatus: "active" }),
      message("A2", { parentMessageId: "U1", conversationId: "ua", conversationStatus: "active" }),
      message("U3", { parentMessageId: "A2", conversationId: "ua", conversationStatus: "active" }),
      message("U3", { conversationId: "ub", conversationStatus: "active", conversationRootMessageId: "U3" }),
      message("A3", { parentMessageId: "U3", conversationId: "ua", conversationStatus: "active" }),
      message("U4", { parentMessageId: "A3", conversationId: "ua", conversationStatus: "active" }),
      message("B1", { parentMessageId: "U3", conversationId: "ub", conversationStatus: "active" }),
      message("U5", { parentMessageId: "B1", conversationId: "ub", conversationStatus: "active" }),
      message("B1", { conversationId: "ab", conversationStatus: "active", conversationRootMessageId: "B1" }),
      message("A4", { parentMessageId: "B1", conversationId: "ab", conversationStatus: "active" })
    ]);
    const u3 = forest[0]?.children[0]?.children[0]?.children[0];
    const b1 = u3?.children[1];
    expect(forest).toHaveLength(1);
    expect(forest[0]?.messageId).toBe("A1");
    expect(forest[0]?.records).toEqual(expect.arrayContaining([expect.objectContaining({ conversationId: "ua", conversationRootMessageId: "A1" })]));
    expect(u3?.messageId).toBe("U3");
    expect(u3?.records).toHaveLength(2);
    expect(new Set(u3?.records.map((record) => record.conversationId))).toEqual(new Set(["ua", "ub"]));
    expect(u3?.records).toEqual(expect.arrayContaining([
      expect.objectContaining({ conversationId: "ua" }),
      expect.objectContaining({ conversationId: "ub", conversationRootMessageId: "U3" })
    ]));
    expect(b1?.messageId).toBe("B1");
    expect(b1?.records).toHaveLength(2);
    expect(b1?.records).toEqual(expect.arrayContaining([
      expect.objectContaining({ conversationId: "ub" }),
      expect.objectContaining({ conversationId: "ab", conversationRootMessageId: "B1" })
    ]));
    expect(u3?.children.map((child) => child.messageId)).toEqual(["A3", "B1"]);
    expect(b1?.children).toHaveLength(2);
    expect(b1?.children).toEqual(expect.arrayContaining([
      expect.objectContaining({ messageId: "U5", conversationId: "ub" }),
      expect.objectContaining({ messageId: "A4", conversationId: "ab" })
    ]));
    expect(conversationActiveCounts([{ status: "active", counterpart: "user-main" }, { status: "active", counterpart: "user-main" }, { status: "active", counterpart: "b" }])).toEqual({ botBot: 1, userBot: 2, other: 0 });
  });

  it("AC-38, NFR-12: CT-19 starts user-botA from the last botA message of botA-botB", () => {
    const forest = conversationTree([
      message("A1", { conversationId: "ab", conversationStatus: "active", conversationRootMessageId: "A1" }),
      message("B1", { parentMessageId: "A1", conversationId: "ab", conversationStatus: "active" }),
      message("A2", { parentMessageId: "B1", conversationId: "ab", conversationStatus: "active" }),
      message("B2", { parentMessageId: "A2", conversationId: "ab", conversationStatus: "active" }),
      message("A2", { conversationId: "ua", conversationStatus: "active", conversationRootMessageId: "A2" }),
      message("U1", { parentMessageId: "A2", conversationId: "ua", conversationStatus: "active" })
    ]);
    const a2 = forest[0]?.children[0]?.children[0];
    expect(forest).toHaveLength(1);
    expect(forest[0]?.messageId).toBe("A1");
    expect(forest[0]?.records).toEqual(expect.arrayContaining([expect.objectContaining({ conversationId: "ab", conversationRootMessageId: "A1" })]));
    expect(a2?.messageId).toBe("A2");
    expect(a2?.records).toHaveLength(2);
    expect(a2?.records).toEqual(expect.arrayContaining([
      expect.objectContaining({ conversationId: "ab" }),
      expect.objectContaining({ conversationId: "ua", conversationRootMessageId: "A2" })
    ]));
    expect(a2?.children).toHaveLength(2);
    expect(a2?.children).toEqual(expect.arrayContaining([
      expect.objectContaining({ messageId: "B2", conversationId: "ab" }),
      expect.objectContaining({ messageId: "U1", conversationId: "ua" })
    ]));
    expect(conversationActiveCounts([{ status: "active", counterpart: "b" }, { status: "active", counterpart: "user-main" }])).toEqual({ botBot: 1, userBot: 1, other: 0 });
  });
});
