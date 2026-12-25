import { z } from "zod";
import { AgentActionSchema, AgentCoreInputSchema, AgentCoreOutputSchema, AgentDesireSchema, AgentStateSchema, AgentTurnSchema, ConcernActivityIntentSchema, ConcernChangeSchema, ConcernSchema, EpisodicMemorySchema, EventAssessmentSchema, initialSelfFromConfig, InitialSelfConfigSchema, MessageEnvelopeSchema, PersistedSelfSchema, SelfSchema } from "../../src/domain/contracts.js";
import { ConcernReflectorOutputSchema } from "../../src/application/reflection.js";
import { agentCoreInputFixture, messageFixture } from "../../src/testing/contract-fixtures.js";
import { modelObservationForAgentCore, observationFromEvent } from "../../src/infrastructure/persistence/postgres-agent-context-loader.js";
import { resolveEventSkills } from "../../src/infrastructure/agent/deep-agent-prompt.js";

describe("domain contracts", () => {
  it("FR-77: keeps transport actor identity only in the audit observation", () => {
    const audit = observationFromEvent({ id: "event-peer", agentId: "shiro", kind: "message-received", occurredAt: "2026-01-01T00:00:00Z", payload: { text: "hello", senderKind: "peer", addressing: "observed", actorId: "discord-peer-id", actorType: "agent", peerName: "アカ", addressedTo: "user", replyTo: { speakerName: "アカ", addressedTo: "user" }, sourceType: "discord", sourceId: "discord-channel-id", subjectId: "aka" } });
    const model = modelObservationForAgentCore(audit);
    expect(audit).toMatchObject({ actor: { id: "discord-peer-id" }, source: { id: "discord-channel-id" } });
    expect(model).not.toHaveProperty("actor"); expect(model.source).toEqual({ type: "discord", direct: false });
    expect(model.content).toEqual({ senderKind: "peer", addressing: "observed", peerName: "アカ", addressedTo: "user", replyTo: { speakerName: "アカ", addressedTo: "user" } });
    expect(JSON.stringify(model)).not.toContain("discord-peer-id"); expect(JSON.stringify(model)).not.toContain("discord-channel-id"); expect(JSON.stringify(model)).not.toContain("aka");
  });

  it("FR-47: keeps scheduler internal Event targetKind without exposing internal metadata", () => {
    const idle = observationFromEvent({ id: "scheduler-idle", agentId: "a", kind: "internal", occurredAt: "2026-01-01T00:00:00Z", payload: { targetKind: "idle", schedulerGenerated: true, explorationCandidates: ["a"], targetId: "internal-id", reason: "定期起動" } });
    expect(modelObservationForAgentCore(idle).content).toEqual({ targetKind: "idle" });
    const g3 = observationFromEvent({ id: "scheduler-g3", agentId: "a", kind: "internal", occurredAt: "2026-01-01T00:00:00Z", payload: { targetKind: "prediction-g3-result", output: { hypotheses: ["x"] }, sourcePredictionId: "prediction-id", schedulerGenerated: true } });
    const g3View = modelObservationForAgentCore(g3);
    expect(g3View.content).toEqual({ targetKind: "prediction-g3-result" });
    expect(JSON.stringify(g3View)).not.toContain("prediction-id");
    expect(JSON.stringify(g3View)).not.toContain("hypotheses");
    for (const [kind, targetKind, expected] of [
      ["internal", "idle", "response"],
      ["internal", "concern-formation", "concern-formation"],
      ["internal", "concern-due", "concern-due"],
      ["internal", "prediction-g3-result", "prediction-g3-result"],
      ["system", "scheduled-task", "scheduled-task"]
    ] as const) {
      const view = modelObservationForAgentCore(observationFromEvent({ id: `route-${targetKind}`, agentId: "a", kind, occurredAt: "2026-01-01T00:00:00Z", payload: { targetKind, schedulerGenerated: true } }));
      expect(view.content).toEqual({ targetKind });
      expect(resolveEventSkills(kind, targetKind)).toEqual([expected]);
    }
  });

  it("FR-17, FR-18, FR-19, FR-21, FR-92: represents every single-recipient action", () => {
    for (const action of [
      { type: "respond", content: "Hello" },
      { type: "respond", content: "それ、気になる", recipient: "channel" },
      { type: "no-external-action", reason: "Nothing due" }
    ]) expect(AgentActionSchema.safeParse(action).success).toBe(true);
    expect(AgentActionSchema.safeParse({ type: "respond", content: "共有", peer: { name: "アカ", content: "返信" } }).success).toBe(false);
    expect(AgentActionSchema.safeParse({ type: "respond", content: "共有", recipient: "channel" }).success).toBe(true);
    expect(AgentActionSchema.safeParse({ type: "respond", content: "アカへ", recipient: "アカ" }).success).toBe(false);
    expect(AgentActionSchema.safeParse({ type: "refuse", content: "I can't help" }).success).toBe(false);
    expect(AgentActionSchema.safeParse({ type: "tool", call: { id: "c", name: "web", input: {} } }).success).toBe(false);
    expect(AgentActionSchema.safeParse({ type: "wait", reason: "Later" }).success).toBe(false);
  });

  it("FR-6, FR-7, FR-10: defines the redesigned natural-language Self, State, Memory, Assessment and Turn", () => {
    expect(SelfSchema.parse({ character: "曖昧さを急いで埋めない", values: "対話から学んできた", communicationStyle: "簡潔に話す", boundaries: "推測を断定しない" })).toBeDefined();
    expect(AgentStateSchema.parse({ concerns: [{ id: "c1", focus: "関係", motiveKinds: ["relationship"], status: "active" }],  })).toBeDefined();
    expect(EpisodicMemorySchema.parse({ id: "m1", summary: "約束が破られた", significance: "信頼への懸念が生じた", subjects: ["user"], occurredAt: "2026-01-01T00:00:00Z", createdAt: "2026-01-01T00:00:01Z" })).toBeDefined();
    expect(EventAssessmentSchema.parse({ emotions: [{ emotion: "anger", targetKind: "subject", targetLabel: "アカ", sourceKinds: ["external"], intensity: 4 }, { emotion: "sadness", targetKind: "event", targetLabel: "喪失", sourceKinds: ["external"], intensity: 2 }] })).toBeDefined();
    expect(AgentDesireSchema.safeParse({ focus: "境界", intention: "express" }).success).toBe(true);
    expect(AgentDesireSchema.safeParse({ focus: "境界", intention: "返答する" }).success).toBe(false);
    expect(AgentTurnSchema.safeParse({ desire: { focus: "境界", intention: "express" }, action: { type: "respond", content: "今回は待つ" } }).success).toBe(true);
    expect(AgentTurnSchema.safeParse({ desire: { focus: "待機", intention: "rest" }, action: { type: "wait" } }).success).toBe(false);
  });

  it("FR-6: gives every Self field a distinct compact current-state contract", () => {
    const schema = z.toJSONSchema(SelfSchema);
    const properties = schema.properties as Record<string, Record<string, unknown>>;
    expect(properties.character).toMatchObject({ maxLength: 1000 });
    expect(properties.values).toMatchObject({ maxLength: 1000 });
    expect(properties.communicationStyle).toMatchObject({ maxLength: 1000 });
    expect(properties.boundaries).toMatchObject({ maxLength: 1000 });
    expect(SelfSchema.safeParse({ character: "あ".repeat(1001) }).success).toBe(false);
    expect(SelfSchema.safeParse({ values: "あ".repeat(1001) }).success).toBe(false);
    expect(SelfSchema.safeParse({ communicationStyle: "あ".repeat(1001) }).success).toBe(false);
    expect(SelfSchema.safeParse({ boundaries: "あ".repeat(1001) }).success).toBe(false);
  });

  it("FR-6: enforces the bounded Self contract for persisted and model-facing reads", () => {
    const legacy = { identity: "探究する個体", disposition: "曖昧さを急いで埋めない", selfStory: "対話から学んできた" };
    expect(PersistedSelfSchema.safeParse(legacy).success).toBe(false);
    expect(SelfSchema.safeParse(legacy).success).toBe(false);
    const input = agentCoreInputFixture();
    expect(AgentCoreInputSchema.safeParse({ ...input, currentSelf: { ...input.currentSelf, ...legacy } }).success).toBe(false);
  });

  it("FR-6: applies the writer contract when initial configuration becomes Self", () => {
    const config = InitialSelfConfigSchema.parse({
      version: 1,
      family: { id: "family", name: "family" },
      agent: { id: "agent" },
      personModels: [{ subjectId: "agent", aspects: { character: { summary: "共通の傾向\n初期傾向" }, values: { summary: "自己理解\n継続性" } } }]
    });
    expect(initialSelfFromConfig(config)).toMatchObject({ character: "共通の傾向\n初期傾向", values: "自己理解\n継続性" });
    expect(() => initialSelfFromConfig(InitialSelfConfigSchema.parse({ ...config, personModels: [{ subjectId: "agent", aspects: { character: { summary: "共通の傾向\n初期傾向" }, values: { summary: "あ".repeat(501) + "\n" + "い".repeat(501) } } }] }))).toThrow();
  });

  it("OV-06, FR-93: enforces the bounded Concern contract for persisted and model-facing reads", () => {
    expect(ConcernSchema.safeParse({ id: "legacy", focus: "d".repeat(1_000), motiveKinds: [], status: "active" }).success).toBe(false);
    expect(ConcernSchema.safeParse({ id: "closed", focus: "", motiveKinds: [], status: "inactive" }).success).toBe(false);
    expect(ConcernSchema.safeParse({ id: "valid", focus: "関心", motiveKinds: ["curiosity"], status: "active" }).success).toBe(true);
    expect(ConcernChangeSchema.safeParse({ operation: "create", concern: { focus: "d".repeat(161), motiveKinds: ["curiosity"], status: "active" } }).success).toBe(false);
    expect(ConcernReflectorOutputSchema.safeParse({ concernChange: { operation: "create", focus: "新しい関心", motiveKinds: ["curiosity"] } }).success).toBe(false);
    expect(ConcernReflectorOutputSchema.safeParse({ concernChange: { operation: "update", intent: "refine", reason: "関心を具体化する" } }).success).toBe(true);
    expect(ConcernReflectorOutputSchema.safeParse({ concernChange: { operation: "update", intent: "invalid", reason: "関心を具体化する" } }).success).toBe(false);
  });

  it("FR-69, NFR-7: permits lineage audit fields only on derived Concern Activity", () => {
    expect(ConcernActivityIntentSchema.safeParse({ concernId: "child", kind: "derived", eventId: "event", sourceConcernId: "parent", evidenceMemoryIds: ["memory"] }).success).toBe(true);
    expect(ConcernActivityIntentSchema.safeParse({ concernId: "created", kind: "created", eventId: "event", sourceConcernId: "parent" }).success).toBe(false);
    expect(ConcernActivityIntentSchema.safeParse({ concernId: "derived", kind: "derived", eventId: "event", sourceConcernId: "parent" }).success).toBe(false);
  });

  it("FR-23: bounds generated Agent Core text by each field's purpose", () => {
    const base = { desire: "具体的に話したい", action: { type: "respond" as const, content: "返答" } };
    expect(AgentTurnSchema.safeParse({ ...base, desire: "d".repeat(801) }).success).toBe(false);
    expect(AgentTurnSchema.safeParse({ ...base, action: { type: "respond", content: "c".repeat(6_001) } }).success).toBe(false);
    expect(AgentTurnSchema.safeParse({ ...base, action: { type: "no-external-action", reason: "r".repeat(801) } }).success).toBe(false);
    expect(AgentTurnSchema.safeParse({ ...base, patch: { concern: { operation: "upsert", concern: { id: "c", focus: "d".repeat(241), motiveKinds: ["curiosity"], status: "active" } } } }).success).toBe(false);
    expect(AgentTurnSchema.safeParse({ ...base, patch: { relationship: { operation: "upsert", relationship: { subjectId: "user", description: "d".repeat(801) } } } }).success).toBe(false);
    expect(AgentTurnSchema.safeParse({ ...base, patch: { remember: { content: "m".repeat(801), perspective: "user" } } }).success).toBe(false);
  });

  it("FR-3, FR-9: bounds targeted event emotions and resolutions", () => {
    const appraisal = { emotion: "joy", targetKind: "event", targetLabel: "問題の解決", sourceKinds: ["external"], intensity: 2 };
    expect(EventAssessmentSchema.safeParse({ meaning: "会話を再開する呼び掛け", emotions: [appraisal] }).success).toBe(false);
    expect(EventAssessmentSchema.safeParse({ emotions: [appraisal] }).success).toBe(true);
    expect(EventAssessmentSchema.safeParse({ emotions: [{ ...appraisal, intensity: 6 }] }).success).toBe(false);
    expect(EventAssessmentSchema.safeParse({ emotions: [appraisal, { ...appraisal, causeLabel: "別の原因" }] }).success).toBe(true);
    const properties = z.toJSONSchema(EventAssessmentSchema).properties as Record<string, Record<string, unknown>>;
    expect(properties).not.toHaveProperty("meaning");
    expect(properties).not.toHaveProperty("feeling");
    expect(properties.emotions).toMatchObject({ maxItems: 3, type: "array" });
    expect(properties.emotionResolutions).toMatchObject({ maxItems: 5, type: "array" });
  });

  it("FR-9: does not give new Agents a global Mood vector", () => {
    const config = InitialSelfConfigSchema.parse({ version: 1, family: { id: "family", name: "family" }, agent: { id: "agent" }, personModels: [{ subjectId: "agent", aspects: { character: { summary: "考える" } } }] });
    expect(config.initialState).toEqual({ concerns: [] });
    expect(config).not.toHaveProperty("affectDynamics");
  });

  it("FR-1, FR-3: maps every Event kind to an objective, provenance-aware Observation", () => {
    for (const kind of ["message-received", "user-message", "tool-result", "time", "external", "internal", "system"] as const) {
      const observation = observationFromEvent({ id: `event-${kind}`, agentId: "a", kind, occurredAt: "2026-01-01T00:00:00Z", payload: { text: "reported fact", actorId: "actor", actorType: kind === "external" ? "agent" : "human", sourceType: kind === "external" ? "agent" : "terminal", provenance: { channel: "test" } }, causationId: "cause", correlationId: "correlation" });
      expect(observation).toMatchObject({ kind, actor: { id: "actor" }, causationId: "cause", correlationId: "correlation", content: { text: "reported fact" } });
      expect(observation.source?.direct).toBe(kind !== "external" && kind !== "tool-result");
    }
  });

  it("NFR-1, NFR-10: rejects attempt, TTL and ownership violations", () => {
    expect(MessageEnvelopeSchema.safeParse({ ...messageFixture({}), hop: 33 }).success).toBe(true);
    expect(MessageEnvelopeSchema.safeParse(messageFixture({ attempt: 33 })).success).toBe(false);
    expect(MessageEnvelopeSchema.safeParse(messageFixture({ expiresAt: "2025-01-01T00:00:00Z" })).success).toBe(false);
    const input = agentCoreInputFixture();
    expect(AgentCoreInputSchema.safeParse({ ...input, memories: [{ id: "m", agentId: "agent-b", kind: "episodic", content: "Other experience", occurredAt: "2026-01-01T00:00:00Z", createdAt: "2026-01-02T00:00:00Z", relatedSubjectIds: [], evidenceEventIds: [] }] }).success).toBe(false);
  });

  it("FR-5, FR-6: rejects removed legacy Self input", () => {
    const input = agentCoreInputFixture();
    expect(AgentCoreInputSchema.safeParse(input).success).toBe(true);
    expect(AgentCoreInputSchema.safeParse({ ...input, self: { id: input.run.agentId } }).success).toBe(false);
  });

  it("FR-77: rejects other person models from another observer or with the self subject", () => {
    const input = agentCoreInputFixture();
    const model = { id: "pm-1", observerAgentId: "other-agent", subjectId: "user-main", version: 0, aspects: [{ aspect: "character", summary: "傾向", updatedAt: "2026-01-01T00:00:00.000Z" }] };
    expect(AgentCoreInputSchema.safeParse({ ...input, otherPersonModels: [model] }).success).toBe(false);
    expect(AgentCoreInputSchema.safeParse({ ...input, otherPersonModels: [{ ...model, observerAgentId: input.run.agentId, subjectId: input.run.agentId }] }).success).toBe(false);
  });


  it("FR-85: confines the Agent Core output contract to the action", () => {
    const action = { type: "no-external-action", reason: "発話しない" };
    expect(AgentCoreOutputSchema.safeParse({ action }).success).toBe(true);
    expect(AgentCoreOutputSchema.safeParse({ action, memory: [{ content: "直接書込み" }] }).success).toBe(false);
    expect(AgentCoreOutputSchema.safeParse({ action, relationship: { subjectId: "peer", description: "直接書込み" } }).success).toBe(false);
  });

});
