import { describe, expect, it } from "vitest";

import type { ConcernFormationInput } from "../../src/application/concern-formation.js";
import { ConcernMotiveKindsSchema } from "../../src/domain/contracts.js";
import { concernFormationSystemPrompt, formConcernWithRepair } from "../../src/infrastructure/agent/concern-formation-model.js";
import type { Logger } from "../../src/observability/logger.js";

const input: ConcernFormationInput = {
  agentId: "shiro",
  self: { identity: "シロ", disposition: "気になる差を追う", selfStory: "経験を次へつなぐ", commitments: [] },
  mood: { updatedAt: "2026-11-28T00:00:00.000Z", levels: {} },
  experience: { summary: "展示の記録に差があった", facts: ["二つの記録が異なる"] },
  memories: [{ content: "以前も記録の差を気にした" }]
};

describe("Concern Formation model", () => {
  it("keeps motive enum meanings in the schema, not the system prompt", () => {
    const description = ConcernMotiveKindsSchema.description ?? "";
    for (const value of ["curiosity", "verification", "relationship", "commitment", "expression", "play", "self-continuity", "avoidance"]) expect(description).toContain(value);
    expect(description).toContain("知りたい");
    expect(concernFormationSystemPrompt).not.toContain("curiosity");
  });

  it("repairs one invalid structured result without logging the raw output", async () => {
    const calls: unknown[] = [];
    const logs: unknown[] = [];
    const logger: Logger = {
      log: (_level, _step, fields) => { logs.push(fields); },
      child: () => logger
    };
    const output = await formConcernWithRepair((_prompt, payload) => {
      calls.push(payload);
      return Promise.resolve(calls.length === 1
        ? '{"focus":"展示記録の差","motiveKinds":["curiosity","investigation"]}'
        : '{"focus":"展示記録の差","motiveKinds":["verification"]}');
    }, input, new AbortController().signal, logger);
    expect(output).toEqual({ focus: "展示記録の差", motiveKinds: ["verification"] });
    expect(calls).toHaveLength(2);
    const repairPayload = calls[1];
    expect(typeof repairPayload).toBe("object");
    expect(repairPayload).not.toBeNull();
    if (typeof repairPayload === "object" && repairPayload !== null) {
      const record = repairPayload as Record<string, unknown>;
      expect(record.input).toBeDefined();
      expect(Array.isArray(record.validationIssues)).toBe(true);
    }
    expect(logs).toContainEqual(expect.objectContaining({ attempt: 1, issueCount: 1, returnedKeys: "focus,motiveKinds" }));
    expect(JSON.stringify(logs)).not.toContain("investigation");
  });

  it("fails only after the repair result is invalid too", async () => {
    let calls = 0;
    await expect(formConcernWithRepair(() => {
      calls += 1;
      return Promise.resolve('{"focus":"展示記録の差","motiveKinds":["unknown"]}');
    }, input, new AbortController().signal)).rejects.toThrow("Concern formation output failed schema validation");
    expect(calls).toBe(2);
  });
});
