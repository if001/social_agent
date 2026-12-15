import { readFile } from "node:fs/promises";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import { runEvaluation } from "../../src/evaluation/runner.js";
import { evaluationScenarios, validateScenarioPairs } from "../../src/evaluation/scenarios.js";
import { ResourceScope, temporaryDirectory } from "../../src/testing/resource-scope.js";

const pairIds = ["name-gap", "basic-person", "person-concern", "active-concern"] as const;

describe("person knowing profile evaluation scenarios", () => {
  it("NFR-12, FR-90: defines name, basic, person, concern and active-concern scenarios", () => {
    expect(validateScenarioPairs(evaluationScenarios)).toEqual([]);
    for (const pairId of pairIds) {
      const pair = evaluationScenarios.filter(({ pairId: id }) => id === pairId);
      expect(pair).toHaveLength(2);
      expect(pair.every(({ agentCoreInputs }) => agentCoreInputs.every(({ personKnowingProfile }) => personKnowingProfile !== undefined))).toBe(true);
    }
    const active = evaluationScenarios.find(({ pairId }) => pairId === "active-concern");
    expect(active?.agentCoreInputs[0]?.state.concerns).toEqual([expect.objectContaining({ status: "active", focus: "論文の査読結果を確認する" })]);
    expect(active?.semanticRubric).toContain("does-not-force-change-active-concern");
  });

  it("NFR-12: runs the existing evaluation rules with an 80% semantic pass threshold", async () => {
    const scope = new ResourceScope(); const root = await temporaryDirectory(scope);
    const pair = evaluationScenarios.filter(({ pairId }) => pairId === "active-concern");
    const summary = await runEvaluation({
      scenarios: pair, repetitions: 5,
      executor: { execute: (scenario, repetition) => Promise.resolve({ input: { scenarioId: scenario.id, repetition }, output: {}, stateDiff: {}, evidenceMemories: [], referencedEvidenceIds: [], evidenceOwnershipValid: true, toolTrace: [], involvedAgentIds: ["agent-a"], dataOwnerAgentIds: ["agent-a"], proposedStateTargets: [], limitsRespected: true, schemaValid: true }) },
      evaluator: { evaluate: (scenario, result) => {
        const input = result.input as { scenarioId: string; repetition: number };
        const failed = scenario.id === "PAIR-ACTIVE-CONCERN-B" && input.repetition === 1;
        return Promise.resolve(Object.fromEntries(scenario.semanticRubric.map((item) => [item, failed ? "fail" as const : "pass" as const])));
      } },
      artifactRoot: root, metadata: { createdAt: "2026-01-01T00:00:00.000Z", buildRevision: "test", promptVersion: "test", config: {} }, signal: new AbortController().signal
    });
    expect(summary.passed).toBe(true);
    expect(summary.scenarios.find(({ id }) => id === "PAIR-ACTIVE-CONCERN-B")).toMatchObject({ semanticPasses: 4, passed: true });
    const packet = JSON.parse(await readFile(join(root, summary.groupId, "PAIR-ACTIVE-CONCERN-B-1.json"), "utf8")) as { semanticPass: boolean };
    expect(packet.semanticPass).toBe(false);
    await scope.close();
  });
});
