import { describe, expect, it } from "vitest";

import { buildAgentSubstrate, defaultStaticSubstrateProfile, substrateCapabilitiesFromEnvironment, substrateView } from "../../src/application/substrate.js";

describe("AgentSubstrate", () => {
  it("AC-36, FR-130: describes the replaceable software body and shared knowledge without IDs", () => {
    const substrate = buildAgentSubstrate(defaultStaticSubstrateProfile, ["retrieval_search", "web_list"]);
    expect(substrate.knowledge).toEqual({ memory: "agent-private", conversation: "exchange", web: "shared-archive" });
    expect(substrate.tools.available).toEqual(["memory", "web"]);
    expect(substrateView(substrate).description).toContain("software-process");
    expect(substrateView(substrate).description).toContain("器が変わっても自分は続く");
    expect(substrateView(substrate).description).toContain("思考の実装が変わっても記憶と関係は続く");
    expect(substrateView(substrate).description).toContain("経験は器に依存しない");
    expect(substrateView(substrate).description).toContain("できることが変わっても自己は連続する");
    expect(substrateView(substrate).description).not.toContain("Modelは llm");
    expect(substrateView(substrate).description).not.toContain("Memoryは postgres");
    expect(substrate.physical).toMatchObject({ presence: "none", mobility: "none" });
    expect(substrate.actionRange).toMatchObject({ physicalMeeting: "unavailable", travel: "unavailable" });
    expect(substrateView(substrate).description).toContain("待ち合わせ=unavailable");
    expect(substrate.capabilities.scheduledTasks.create).toBe("explicit-user-request-only");
    const configured = buildAgentSubstrate(defaultStaticSubstrateProfile, ["retrieval_search", "web_list"], substrateCapabilitiesFromEnvironment({ idleIntervalMs: 7_200_000, conversation: { maxTurns: 15, maxActive: 3, resumeTtlMs: 86_400_000, replyCooldownMs: 60_000, burstTurns: 5, burstCooldownMs: 1_800_000 }, hasChannelOutput: true }));
    expect(configured.capabilities).toMatchObject({ autonomy: { idle: { intervalMs: 7_200_000 } }, conversation: { maxTurns: 15, burstTurns: 5, burstCooldownMs: 1_800_000 }, output: { proactiveChannelPost: true } });
    expect(substrateView(configured).description).toContain("2時間ごとに自律的に考える");
    expect(substrateView(configured).description).toContain("最大 15 ターン");
    expect(substrateView(configured).description).toContain("5ターンごとに30分のクールダウン");
    expect(substrateView(configured).description).toContain("file_deleteは復元Toolがない");
    expect(substrateView(configured).description).toContain("Scheduled Taskは実行前だけ取消できる");
    expect(JSON.stringify(substrate)).not.toContain("agent:");
  });
});
