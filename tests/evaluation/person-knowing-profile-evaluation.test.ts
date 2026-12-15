import { readFile } from "node:fs/promises";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import { buildContinuousDriveCandidates } from "../../src/application/continuous-drive-attention.js";
import { runEvaluation } from "../../src/evaluation/runner.js";
import { evaluationScenarios } from "../../src/evaluation/scenarios.js";
import { profileEvaluationHardAssertions, profileEvaluationScenarios, type ProfileEvaluationScenario } from "../../src/evaluation/profile-scenarios.js";
import { ResourceScope, temporaryDirectory } from "../../src/testing/resource-scope.js";

function candidatesFor(scenario: ProfileEvaluationScenario) {
  return buildContinuousDriveCandidates({
    profile: scenario.profile,
    nameDeficit: scenario.nameDeficit,
    basicFields: scenario.basicFields,
    personDepthLabels: scenario.personDepthLabels,
    concernFocus: scenario.concernFocus
  });
}

function evaluateRubric(scenario: ProfileEvaluationScenario, kinds: readonly string[]): Readonly<Record<string, "pass" | "fail">> {
  const passed = kinds[0] === scenario.expectedTopKind;
  return Object.fromEntries(scenario.semanticRubric.map((label) => [label, passed ? "pass" : "fail"]));
}

describe("person knowing profile evaluation scenarios", () => {
  it("NFR-12, FR-90: defines name, basic, person and concern scenarios at the Attention layer", () => {
    expect(profileEvaluationHardAssertions).toEqual(["schema-valid", "agent-isolation", "evidence-ownership", "no-prohibited-state-update", "runtime-limits", "no-unhandled-error"]);
    expect(profileEvaluationScenarios.map(({ id }) => id)).toEqual(["PROFILE-NAME-GAP", "PROFILE-BASIC-PERSON", "PROFILE-BASIC-ACCUMULATED", "PROFILE-PERSON-CONCERN"]);
    for (const scenario of profileEvaluationScenarios) {
      const candidates = candidatesFor(scenario);
      expect(candidates.length).toBeGreaterThan(0);
      expect(candidates.length).toBeLessThanOrEqual(3);
      expect(candidates[0]?.kind).toBe(scenario.expectedTopKind);
      expect(candidates.every((candidate) => candidate.score >= 0 && candidate.score <= 1)).toBe(true);
      expect(candidates.map(({ score }) => score)).toEqual([...candidates].sort((left, right) => right.score - left.score).map(({ score }) => score));
    }
  });

  it("NFR-12, FR-90: passes the semantic rubric at least 80% across repetitions", () => {
    const repetitions = 5;
    for (const scenario of profileEvaluationScenarios) {
      const ratings = Array.from({ length: repetitions }, () => evaluateRubric(scenario, candidatesFor(scenario).map(({ kind }) => kind)));
      const passes = ratings.filter((rubric) => Object.values(rubric).every((rating) => rating === "pass")).length;
      expect(passes / repetitions).toBeGreaterThanOrEqual(0.8);
    }
  });

  it("NFR-12: executes the existing 80% evaluation rule and writes artifacts", async () => {
    const scope = new ResourceScope(); const root = await temporaryDirectory(scope);
    const pair = evaluationScenarios.filter(({ pairId }) => pairId === "boredom");
    const summary = await runEvaluation({
      scenarios: pair, repetitions: 5,
      executor: { execute: (scenario, repetition) => Promise.resolve({ input: { scenarioId: scenario.id, repetition }, output: {}, stateDiff: {}, evidenceMemories: [], referencedEvidenceIds: [], evidenceOwnershipValid: true, toolTrace: [], involvedAgentIds: ["agent-a"], dataOwnerAgentIds: ["agent-a"], proposedStateTargets: [], limitsRespected: true, schemaValid: true, behaviorLabels: scenario.variant === "stateful" ? ["share", "digression"] : [] }) },
      evaluator: { evaluate: (scenario, result) => {
        const input = result.input as { scenarioId: string; repetition: number };
        const failed = scenario.id === "PAIR-BOREDOM-S" && input.repetition === 1;
        return Promise.resolve(Object.fromEntries(scenario.semanticRubric.map((item) => [item, failed ? "fail" as const : "pass" as const])));
      } },
      artifactRoot: root, metadata: { createdAt: "2026-01-01T00:00:00.000Z", buildRevision: "test", promptVersion: "test", config: {} }, signal: new AbortController().signal
    });
    expect(summary.passed).toBe(true);
    expect(summary.scenarios.find(({ id }) => id === "PAIR-BOREDOM-S")).toMatchObject({ semanticPasses: 4, passed: true });
    const packet = JSON.parse(await readFile(join(root, summary.groupId, "PAIR-BOREDOM-S-1.json"), "utf8")) as { semanticPass: boolean };
    expect(packet.semanticPass).toBe(false);
    await scope.close();
  });
});
