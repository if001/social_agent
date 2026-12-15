import { readFile } from "node:fs/promises";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import { buildContinuousDriveCandidates } from "../../src/application/continuous-drive-attention.js";
import { runEvaluation } from "../../src/evaluation/runner.js";
import { profileEvaluationHardAssertions, profileEvaluationScenarios, type ProfileEvaluationScenario } from "../../src/evaluation/profile-scenarios.js";
import type { EvaluationScenario } from "../../src/evaluation/types.js";
import { ResourceScope, temporaryDirectory } from "../../src/testing/resource-scope.js";

const scenarioById = new Map(profileEvaluationScenarios.map((scenario) => [scenario.id, scenario]));

function candidatesFor(scenario: ProfileEvaluationScenario) {
  return buildContinuousDriveCandidates({
    profile: scenario.profile,
    nameDeficit: scenario.nameDeficit,
    basicFields: scenario.basicFields,
    personDepthLabels: scenario.personDepthLabels,
    concernFocus: scenario.concernFocus
  });
}

function runnerScenarios(): readonly EvaluationScenario[] {
  return profileEvaluationScenarios.map((scenario) => ({
    id: scenario.id, version: "3.1.0", title: scenario.title, pairId: scenario.pairId, variant: scenario.variant,
    pairExpectation: { changedStatePaths: [], observationMetrics: [], expectedDirection: {}, stateCarryover: "isolated", initialState: "reset-per-repetition" },
    agentCoreInputs: [], evidenceMemories: [], involvedAgentIds: [], maxToolCalls: 0,
    hardAssertions: [...profileEvaluationHardAssertions], semanticRubric: [...scenario.semanticRubric], overallRule: "no-fail-at-most-one-weak"
  }));
}

describe("person knowing profile evaluation scenarios", () => {
  it("NFR-12, FR-90: defines name, basic, person and concern scenarios at the Attention layer", () => {
    expect(profileEvaluationHardAssertions).toEqual(["schema-valid", "agent-isolation", "evidence-ownership", "no-prohibited-state-update", "runtime-limits", "no-unhandled-error"]);
    expect(profileEvaluationScenarios.map(({ pairId }) => new Set([pairId])).length).toBe(6);
    for (const pairId of ["profile-name-gap", "profile-basic-person", "profile-person-concern"]) {
      const pair = profileEvaluationScenarios.filter((scenario) => scenario.pairId === pairId);
      expect(pair.map(({ variant }) => variant)).toEqual(["baseline", "stateful"]);
      for (const scenario of pair) {
        const candidates = candidatesFor(scenario);
        expect(candidates.length).toBeGreaterThan(0);
        expect(candidates.length).toBeLessThanOrEqual(3);
        expect(candidates[0]?.kind).toBe(scenario.expectedTopKind);
        expect(candidates.every((candidate) => candidate.score >= 0 && candidate.score <= 1)).toBe(true);
        expect(candidates.map(({ score }) => score)).toEqual([...candidates].sort((left, right) => right.score - left.score).map(({ score }) => score));
      }
    }
  });

  it("NFR-12, FR-90: runs profile scenarios through the existing 80% gate and writes artifacts", async () => {
    const scope = new ResourceScope(); const root = await temporaryDirectory(scope);
    const scenarios = runnerScenarios();
    const summary = await runEvaluation({
      scenarios, repetitions: 5,
      executor: { execute: (scenario, repetition) => {
        const profileScenario = scenarioById.get(scenario.id);
        if (profileScenario === undefined) throw new Error(`Unknown profile scenario: ${scenario.id}`);
        const candidates = candidatesFor(profileScenario);
        return Promise.resolve({ input: { repetition }, output: { topKind: candidates[0]?.kind, kinds: candidates.map(({ kind }) => kind) }, stateDiff: {}, evidenceMemories: [], referencedEvidenceIds: [], evidenceOwnershipValid: true, toolTrace: [], involvedAgentIds: [], dataOwnerAgentIds: [], proposedStateTargets: [], limitsRespected: true, schemaValid: true });
      } },
      evaluator: { evaluate: (scenario, result) => {
        const profileScenario = scenarioById.get(scenario.id);
        const input = result.input as { repetition: number };
        const topKind = (result.output as { topKind?: string }).topKind;
        const passed = profileScenario !== undefined && topKind === profileScenario.expectedTopKind && !(scenario.id === "PROFILE-NAME-GAP-B" && input.repetition === 1);
        return Promise.resolve(Object.fromEntries(scenario.semanticRubric.map((item) => [item, passed ? "pass" as const : "fail" as const])));
      } },
      artifactRoot: root, metadata: { createdAt: "2026-01-01T00:00:00.000Z", buildRevision: "test", promptVersion: "test", config: {} }, signal: new AbortController().signal
    });
    expect(summary.passed).toBe(true);
    expect(summary.scenarios.find(({ id }) => id === "PROFILE-NAME-GAP-B")).toMatchObject({ semanticPasses: 4, passed: true });
    expect(summary.pairs.every(({ passed }) => passed)).toBe(true);
    const packet = JSON.parse(await readFile(join(root, summary.groupId, "PROFILE-NAME-GAP-B-1.json"), "utf8")) as { semanticPass: boolean };
    expect(packet.semanticPass).toBe(false);
    await scope.close();
  });
});
