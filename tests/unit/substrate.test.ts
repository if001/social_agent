import { describe, expect, it } from "vitest";

import { buildAgentSubstrate } from "../../src/application/substrate.js";

describe("AgentSubstrate", () => {
  it("FR-130: describes the replaceable software body and shared knowledge without IDs", () => {
    const substrate = buildAgentSubstrate({ relationships: [{ description: "アカとは記録を照合する" }], tools: ["retrieval_search", "web_list"] });
    expect(substrate).toEqual({ body: "software-agent", replaceable: true, instanceBound: true, persistentMemory: true, sharedKnowledge: ["アカとは記録を照合する"], tools: ["retrieval_search", "web_list"] });
    expect(JSON.stringify(substrate)).not.toContain("agent:");
  });
});
