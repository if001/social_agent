import { describe, expect, it } from "vitest";

import { AgentRuntime } from "../../src/application/agent-runtime.js";
import { ScriptedAgentHarness } from "../../src/application/scripted-agent-harness.js";
import type { AgentCoreInput, AgentRunResult, DomainEvent, MessageEnvelope, ToolExecutionRecord } from "../../src/domain/contracts.js";
import type { EmotionEpisode } from "../../src/domain/emotion.js";
import type { ObservationGateAudit } from "../../src/application/observation-gate.js";
import type { ConversationRouteAudit } from "../../src/application/idle-conversation-gate.js";
import { InMemoryRuntimePersistence } from "../../src/testing/in-memory-runtime-persistence.js";
import { agentCoreInputFixture } from "../../src/testing/contract-fixtures.js";
import { SequenceIdGenerator } from "../../src/infrastructure/system.js";

class LoopPersistence extends InMemoryRuntimePersistence {
  constructor(private readonly onEpisodes: (episodes: readonly EmotionEpisode[]) => void, inputFactory: (event: DomainEvent) => AgentCoreInput) {
    super(inputFactory);
  }

  override async commit(message: MessageEnvelope, event: DomainEvent, input: AgentCoreInput, result: AgentRunResult, update: Parameters<InMemoryRuntimePersistence["commit"]>[4], outgoing: readonly MessageEnvelope[], subjectIds?: readonly string[], gate?: ObservationGateAudit, receiptPreclaimed?: boolean, composition?: unknown, transition?: unknown, route?: ConversationRouteAudit, activeConversationId?: string): Promise<"committed" | "duplicate"> {
    this.onEpisodes([...update.episodes]);
    return super.commit(message, event, input, result, update, outgoing, subjectIds, gate, receiptPreclaimed, composition, transition, route, activeConversationId);
  }
}

const toolExecutions: ToolExecutionRecord[] = [];

describe("emotion action loop", () => {
  it("FR-9: resolves a subject target to the current Event subject ID", async () => {
    let kept: readonly EmotionEpisode[] = [];
    const persistence = new LoopPersistence((next) => { kept = next; }, (event) => {
      const input = agentCoreInputFixture();
      input.run = { ...input.run, eventId: event.id, agentId: event.agentId };
      input.emotionEpisodes = [...kept];
      input.personBasicKnowledge = { subjectKind: "user", stable: true, fields: [] };
      return input;
    });
    const harness = new ScriptedAgentHarness([
      () => ({ output: { action: { type: "no-external-action", reason: "観察した" } }, toolExecutions, assessment: { emotions: [{ emotion: "joy", targetKind: "subject", targetLabel: "ユーザー", sourceKinds: ["external"], intensity: 4 }] } })
    ]);
    const runtime = new AgentRuntime({
      destination: "agent-a", defaultOutputDestination: "terminal",
      queue: { publish: () => Promise.resolve(), subscribe: () => Promise.resolve() },
      harness, persistence, ids: new SequenceIdGenerator(["emotion-subject"]), now: () => new Date("2026-01-01T00:00:00Z")
    });
    await runtime.process({ id: "emotion-subject-event", agentId: "agent-a", kind: "internal", occurredAt: "2026-01-01T00:00:00Z", payload: { targetKind: "idle", subjectId: "user-main" } }, new AbortController().signal);
    expect(persistence.updates[0]?.changed).toEqual([expect.objectContaining({ targetKind: "subject", targetLabel: "ユーザー", targetId: "user-main" })]);
  });

  it("carries a target-directed appraisal from one Action into the next Event context", async () => {
    let episodes: readonly EmotionEpisode[] = [];
    let secondInput: AgentCoreInput | undefined;
    const persistence = new LoopPersistence((next) => { episodes = next; }, (event) => {
      const input = agentCoreInputFixture();
      input.run = { ...input.run, eventId: event.id, agentId: event.agentId };
      input.emotionEpisodes = [...episodes];
      return input;
    });
    const appraisal = { emotion: "joy" as const, targetKind: "event" as const, targetLabel: "挨拶", causeLabel: "相手から声をかけられた", sourceKinds: ["external" as const], intensity: 4 };
    const harness = new ScriptedAgentHarness([
      () => ({ output: { action: { type: "no-external-action", reason: "観察だけを確定する" } }, toolExecutions, assessment: { emotions: [appraisal] } }),
      (input) => { secondInput = input; return { output: { action: { type: "no-external-action", reason: "感情を踏まえて様子を見る" } }, toolExecutions }; }
    ]);
    const runtime = new AgentRuntime({
      destination: "agent-a", defaultOutputDestination: "terminal",
      queue: { publish: () => Promise.resolve(), subscribe: () => Promise.resolve() },
      harness, persistence, ids: new SequenceIdGenerator(["emotion-1"]), now: () => new Date("2026-01-01T00:00:00Z")
    });
    await runtime.process({ id: "emotion-event-1", agentId: "agent-a", kind: "internal", occurredAt: "2026-01-01T00:00:00Z", payload: { targetKind: "idle" } }, new AbortController().signal);
    expect(persistence.updates[0]?.changed).toEqual([expect.objectContaining({ emotion: "joy", targetKind: "event", targetLabel: "挨拶", sourceKinds: ["external"], intensity: 80, status: "active" })]);
    await runtime.process({ id: "emotion-event-2", agentId: "agent-a", kind: "internal", occurredAt: "2026-01-01T00:01:00Z", payload: { targetKind: "idle" } }, new AbortController().signal);
    expect(secondInput?.emotionEpisodes).toEqual([expect.objectContaining({ emotion: "joy", targetKind: "event", targetLabel: "挨拶", intensity: 80, status: "active" })]);
  });
});
