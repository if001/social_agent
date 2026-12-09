import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

import { AgentCorePromptViewSchema, buildAgentCorePromptView } from "../../src/infrastructure/agent/deep-agent-harness.js";
import { agentCoreInputFixture } from "../../src/testing/contract-fixtures.js";

const promptFiles = [
  "src/infrastructure/agent/deep-agent-prompt.ts",
  "skills/idle/SKILL.md",
  "skills/social-message/SKILL.md"
];

describe("Agent Core prompt view", () => {
  it("builds a strict model view from the actual AgentCoreInput", () => {
    const input = agentCoreInputFixture();
    input.conversation = { goal: "展示の記録を確かめる", mode: "inquiry", status: "active" };
    input.previousAssessment = { occurredAt: "2026-01-01T00:00:00.000Z", feeling: [{ emotion: "curiosity", intensity: 3 }] };
    const view = buildAgentCorePromptView(input);
    expect(AgentCorePromptViewSchema.parse(view)).toEqual(view);
    expect(JSON.stringify(view)).toContain("currentConcern");
    expect(JSON.stringify(view)).toContain("conversation");
    expect(JSON.stringify(view)).toContain("lastFeeling");
  });

  it("retains addressedTo and replyTo in the Agent Core event observation", () => {
    const input = agentCoreInputFixture();
    input.observation.content = { senderKind: "peer", addressing: "observed", peerName: "aka", addressedTo: "user", replyTo: { speakerName: "aka", addressedTo: "user" } };
    const view = JSON.stringify(buildAgentCorePromptView(input));
    expect(view).toContain('"addressedTo":"user"');
    expect(view).toContain('"replyTo":{"speakerName":"aka","addressedTo":"user"}');
  });

  it("keeps named prompt terms in the actual view", async () => {
    const input = agentCoreInputFixture();
    input.conversation = { goal: "展示の記録を確かめる", mode: "inquiry", status: "active" };
    input.previousAssessment = { occurredAt: "2026-01-01T00:00:00.000Z", feeling: [{ emotion: "curiosity", intensity: 3 }] };
    const viewText = JSON.stringify(buildAgentCorePromptView(input));
    const texts = await Promise.all(promptFiles.map((file) => readFile(resolve(process.cwd(), file), "utf8")));
    const promptText = texts.join("\n");
    for (const term of ["identity", "disposition", "currentConcern", "conversation", "lastFeeling", "古いGoal"]) {
      const inPrompt = promptText.includes(term);
      const inView = viewText.includes(term);
      expect(inView, `${term} is in prompt but not in AgentCorePromptView`).toBe(inPrompt);
    }
  });

  it("keeps recent conversation histories without requiring alternating roles", () => {
    const input = agentCoreInputFixture();
    input.histories = [
      { role: "user", content: "展示の予定を確認した", occurredAt: "2026-01-01T00:00:00.000Z" },
      { role: "assistant", content: "土曜の午後が空いています", occurredAt: "2026-01-01T00:00:01.000Z" },
      { role: "assistant", content: "比較条件をもう少し見たい", occurredAt: "2026-01-01T00:05:00.000Z" }
    ];
    const view = buildAgentCorePromptView(input);
    expect(view.histories).toEqual(input.histories);
    expect(JSON.stringify(view)).toContain("比較条件をもう少し見たい");
    expect(JSON.stringify(view)).not.toContain("tool");
  });
});
