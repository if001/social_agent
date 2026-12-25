import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

import { AgentCorePromptViewSchema, buildAgentCorePromptView } from "../../src/infrastructure/agent/deep-agent-harness.js";
import { agentCoreInputFixture } from "../../src/testing/contract-fixtures.js";

const promptFiles = [
  "src/infrastructure/agent/deep-agent-prompt.ts",
  "skills/response/SKILL.md"
];

describe("Agent Core prompt view", () => {
  it("builds a strict model view from the actual AgentCoreInput", () => {
    const input = agentCoreInputFixture();
    input.metacognition = { selfChange: "自己変化: 関係理解が深まった", substrate: "ソフトウェアエージェントの器" };
    const view = buildAgentCorePromptView(input);
    expect(AgentCorePromptViewSchema.parse(view)).toEqual(view);
    expect(JSON.stringify(view)).not.toContain("currentConcern");
    expect(JSON.stringify(view)).not.toContain("conversation");
    expect(JSON.stringify(view)).not.toContain("metacognition");
  });

  it("FR-115: builds a bounded prompt view instead of copying full runtime records", () => {
    const input = agentCoreInputFixture();
    input.histories = Array.from({ length: 8 }, (_, index) => ({ role: index % 2 === 0 ? "user" as const : "assistant" as const, content: `message ${String(index)}`, occurredAt: input.run.occurredAt }));
    input.emotionEpisodes = Array.from({ length: 13 }, (_, index) => ({ id: `episode-${String(index)}`, agentId: input.run.agentId, emotion: "curiosity", targetKind: "event", targetLabel: `event-${String(index)}`, sourceKinds: ["self"], intensity: 50, status: "active", origin: "runtime", createdAt: input.run.occurredAt, updatedAt: input.run.occurredAt }));
    input.memoryRetrievalTrace = [{ memoryId: "memory-1", finalRank: 1, matchedBy: ["keyword"], kind: "episodic", selected: true }];
    input.predictionContext = { agentId: input.run.agentId, g3Summary: "previous summary", memoryCandidates: [] };
    input.personKnowingProfile = { subjectId: "peer-1", basicCoverage: 0.1, topicBreadth: 0.2, topicDepth: 0.3, personModelCoverage: 0.4 };
    input.desire = { focus: "展示の予定", intention: "verify" };
    input.desirePolicy = "確認する";
    input.expressionPolicy = { tone: "calm", intensity: "low", guidance: "短く" };
    input.processState = { activityStreak: 3, recentActivityCount: 4, recentActivityShare: 0.5, interruptionCount: 1, continuousEngagement: 2, selfInitiatedRatio: 0.25, toolCallLoad: 2 };
    const view = buildAgentCorePromptView(input);
    expect(view.histories).toEqual(input.histories);
    expect(view.histories).toHaveLength(8);
    expect(view.emotionEpisodes).toHaveLength(5);
    expect(view.desire).toEqual(input.desire);
    expect(view.desirePolicy).toBe(input.desirePolicy);
    expect(view.expressionPolicy).toEqual(input.expressionPolicy);
    expect(view.processState).toEqual(input.processState);
    const text = JSON.stringify(view);
    expect(text).not.toContain("memoryRetrievalTrace");
    expect(text).not.toContain("memory-1");
    expect(text).not.toContain("predictionContext");
    expect(text).not.toContain("previous summary");
    expect(text).not.toContain("personKnowingProfile");
    expect(text).not.toContain("peer-1");
    expect(AgentCorePromptViewSchema.parse(view)).toEqual(view);
  });

  it("FR-9: limits the model episode view to the five-episode working set while retaining all update episodes", () => {
    const input = agentCoreInputFixture();
    input.emotionEpisodes = Array.from({ length: 13 }, (_, index) => ({
      id: `episode-${String(index)}`, agentId: input.run.agentId, emotion: "curiosity", targetKind: "event", targetLabel: `event-${String(index)}`,
      sourceKinds: ["self"], intensity: 50, status: "active", origin: "runtime", createdAt: input.run.occurredAt, updatedAt: input.run.occurredAt
    }));
    const view = buildAgentCorePromptView(input);
    expect(input.emotionEpisodes).toHaveLength(13);
    expect(view.emotionEpisodes).toHaveLength(5);
  });

  it("FR-9: includes FutureProximity in Agent Core prompt view", () => {
    const input = agentCoreInputFixture();
    input.futureProximity = { nextScheduledAt: "2026-01-02T00:00:00.000Z", approaching: true };
    expect(buildAgentCorePromptView(input).futureProximity).toEqual(input.futureProximity);
  });

  it("FR-90: passes processState to Agent Core without adding predictionContext to the prompt", () => {
    const input = agentCoreInputFixture();
    input.processState = { activityStreak: 3, recentActivityCount: 4, recentActivityShare: 0.5, interruptionCount: 1, continuousEngagement: 2, selfInitiatedRatio: 0.25, toolCallLoad: 2 };
    input.predictionContext = {
      agentId: input.run.agentId,
      previousPrediction: {
        id: "prediction-1",
        createdAt: input.run.occurredAt,
        output: { predictions: { g1: { candidates: [] }, g2: { candidates: [] } }, predictionEvaluations: [] }
      },
      g3Summary: "前回のG3要約",
      g3: { findings: [], hypotheses: [], evaluations: [] },
      memoryCandidates: []
    };
    input.rewardSignals = [{ targetKind: "event", targetLabel: "予測と違った出来事", reason: "前回予測との差: g1 unexpected / high", score: 0.7 }];
    const view = buildAgentCorePromptView(input);
    expect(view.processState).toEqual(input.processState);
    expect(view.rewardSignals).toEqual(input.rewardSignals);
    const text = JSON.stringify(view);
    expect(text).not.toContain("prediction-1");
    expect(text).not.toContain("前回のG3要約");
    expect(text).not.toContain("memoryCandidates");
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
    const viewText = JSON.stringify(buildAgentCorePromptView(input));
    const texts = await Promise.all(promptFiles.map((file) => readFile(resolve(process.cwd(), file), "utf8")));
    const promptText = texts.join("\n");
    for (const term of ["character", "values"]) {
      const inPrompt = promptText.includes(term);
      const inView = viewText.includes(term);
      expect(inView, `${term} is in prompt but not in AgentCorePromptView`).toBe(inPrompt);
    }
  });

  it("passes known PersonBasic values without coverage or askPolicy", () => {
    const input = agentCoreInputFixture();
    input.personBasicKnowledge = { subjectKind: "user", stable: true, fields: [
      { field: "callName", status: "known", askPolicy: "natural", value: "アオ" },
      { field: "occupation", status: "known", askPolicy: "natural", value: "研究職" },
      { field: "location", status: "unknown", askPolicy: "natural" }
    ] };
    const view = buildAgentCorePromptView(input);
    expect(view.personBasicValues).toEqual({ subjectKind: "user", values: { callName: "アオ", occupation: "研究職" } });
    expect(JSON.stringify(view)).not.toContain("askPolicy");
    expect(JSON.stringify(view)).not.toContain("stable");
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
