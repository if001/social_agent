import { describe, expect, it } from "vitest";

import { planConversationNormalization, type ConversationNormalizationInput } from "../../src/operations/conversation-normalization.js";

const now = new Date("2026-12-02T00:00:00Z");
const base = (overrides: Partial<ConversationNormalizationInput>): ConversationNormalizationInput => ({
  id: "a:c", agentId: "a", status: "active", counterpartSubjectId: "agent:b", lastActivityAt: new Date("2026-12-01T23:00:00Z"), updatedAt: new Date("2026-12-01T23:00:00Z"),
  outboundTurnCount: 1, outboundMessages: 1, burstTurnCount: 1, totalMessages: 1, lastMessageAt: new Date("2026-12-01T23:00:00Z"), inboundCounterpartSubjectId: null,
  burstCooldownUntil: null, abandonedReason: null, completedAt: null, ...overrides
});

describe("planConversationNormalization", () => {
  it("FR-125: abandons stale active and turn-limit conversations", () => {
    const result = planConversationNormalization([
      base({ id: "stale", lastActivityAt: new Date("2026-11-30T00:00:00Z"), lastMessageAt: new Date("2026-11-30T00:00:00Z") }),
      base({ id: "limit", outboundTurnCount: 15, outboundMessages: 15, totalMessages: 15 })
    ], now);
    expect(result.find((row) => row.id === "stale")).toMatchObject({ status: "abandoned", abandonedReason: "idle_timeout" });
    expect(result.find((row) => row.id === "limit")).toMatchObject({ status: "abandoned", abandonedReason: "turn_limit" });
  });

  it("FR-125: keeps one active conversation per peer and three per agent", () => {
    const rows = [
      base({ id: "old", lastActivityAt: new Date("2026-12-01T20:00:00Z") }),
      base({ id: "new", lastActivityAt: new Date("2026-12-01T23:00:00Z") }),
      ...["c", "d"].map((suffix, index) => base({ id: `other-${suffix}`, counterpartSubjectId: `agent:${suffix}`, lastActivityAt: new Date(`2026-12-01T2${String(index)}:00:00Z`) }))
    ];
    const result = planConversationNormalization(rows, now);
    const active = result.filter((row) => row.status === "active");
    expect(active.filter((row) => row.counterpartSubjectId === "agent:b")).toHaveLength(1);
    expect(active).toHaveLength(3);
  });

  it("FR-125: normalizes burst to modulo five and backfills counterpart", () => {
    const result = planConversationNormalization([base({ id: "burst", counterpartSubjectId: null, inboundCounterpartSubjectId: "agent:b", totalMessages: 12, burstTurnCount: 12 })], now);
    expect(result[0]).toMatchObject({ counterpartSubjectId: "agent:b", burstTurnCount: 2, burstCooldownUntil: null });
  });

  it("FR-125: does not apply peer limits to human conversations", () => {
    const rows = [1, 2, 3, 4].map((index) => base({ id: `human-${String(index)}`, counterpartSubjectId: "user-main", lastActivityAt: new Date(`2026-12-01T2${String(index)}:00:00Z`) }));
    expect(planConversationNormalization(rows, now).every((row) => row.status === "active")).toBe(true);
  });
});
