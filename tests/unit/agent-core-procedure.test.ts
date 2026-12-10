import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import { agentCoreSystemPrompt, resolveEventSkills } from "../../src/infrastructure/agent/deep-agent-prompt.js";

const skill = (name: string) => readFileSync(join(process.cwd(), "skills", name, "SKILL.md"), "utf8");

describe("Agent Core procedure", () => {
  it("keeps the common prompt procedural and bounded", () => {
    expect(agentCoreSystemPrompt.length).toBeLessThanOrEqual(4_500);
    expect(agentCoreSystemPrompt).toContain("今回の決定:");
    expect(agentCoreSystemPrompt).toContain("Agent Coreが決めること:");
    expect(agentCoreSystemPrompt).toContain("現在の事実:");
    expect(agentCoreSystemPrompt).toContain("desirePolicy");
    expect(agentCoreSystemPrompt).toContain("currentConcern");
    expect(agentCoreSystemPrompt).toContain("Actionはrespond");
    expect(agentCoreSystemPrompt).not.toContain("no-external-action");
  });

  it("routes events to their specific skills", () => {
    expect(resolveEventSkills("message-received", undefined)).toEqual(["user-message", "social-message"]);
    expect(resolveEventSkills("internal", "idle")).toEqual(["idle"]);
    expect(resolveEventSkills("system", "scheduled-task")).toEqual(["scheduled-task"]);
  });

  it("keeps event skills limited to event-specific actions", () => {
    const idle = skill("idle");
    expect(idle).toContain("必ず`respond`");
    expect(idle).not.toContain("no-external-action");
    expect(skill("user-message")).toContain("まず依頼・質問へ答える");
    expect(skill("social-message")).toContain("addressing");
    expect(skill("scheduled-task")).toContain("Tool trace");
  });
});
