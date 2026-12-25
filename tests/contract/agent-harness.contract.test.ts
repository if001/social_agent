import { readFileSync } from "node:fs";
import { join } from "node:path";
import { ToolMessage } from "langchain";
import { z } from "zod";
import { ToolRegistry } from "../../src/application/tool-registry.js";
import { agentCoreModelView, AgentCoreModelOutputJsonSchema, DeepAgentHarness, GraphStepCollector, MAX_MODEL_INPUT_TOKENS, checkOllamaChatCapability, createOllamaDeepAgentInvoker, modelCallInputBudget, modelInputBudget, type DeepAgentInvoker } from "../../src/infrastructure/agent/deep-agent-harness.js";
import { modelJsonSchema } from "../../src/infrastructure/agent/model-json-schema.js";
import { agentCoreSystemPrompt } from "../../src/infrastructure/agent/deep-agent-prompt.js";
import { compactPriorToolMessages } from "../../src/infrastructure/agent/tool-history.js";
import { summarizeModelResponse } from "../../src/infrastructure/agent/model-response.js";
import { ScriptedAgentHarness } from "../../src/application/scripted-agent-harness.js";
import { agentCoreInputFixture, fixtureInstant } from "../../src/testing/contract-fixtures.js";
import { AgentCoreOutputSchema, DomainError, type AgentCoreOutput } from "../../src/domain/contracts.js";
const responseSkill = readFileSync(join(process.cwd(), "skills", "response", "SKILL.md"), "utf8");

const output: AgentCoreOutput = { action: { type: "respond", content: "Hello" } };
const result = { output, toolExecutions: [] };

describe("AgentHarness contract", () => {
  it("NFR-5: observes LangGraph supersteps independently from model and Tool budgets", () => {
    const collector = new GraphStepCollector();
    collector.handleChainStart({}, {}, "run-1", undefined, undefined, { langgraph_step: 3 });
    collector.handleChainStart({}, {}, "run-2", undefined, undefined, { langgraph_step: 3 });
    collector.handleChainStart({}, {}, "run-3", undefined, undefined, { langgraph_step: 7 });
    expect(collector.count).toBe(2); expect(collector.highest).toBe(7);
  });
  it("FR-77: uses the shared ID-free view for repair payloads and Tool evidence", () => {
    expect(agentCoreModelView({ id: "event-1", eventId: "event-1", value: { memoryId: "memory-1", content: "根拠" } })).toEqual({ value: { content: "根拠" } });
  });
  it("FR-77: keeps the failure reason in repair Tool evidence without applying success views", async () => {
    let calls = 0; const prompts: string[] = [];
    const registry = new ToolRegistry([{ name: "lookup", description: "Lookup", schema: z.object({}), resultPolicy: { kind: "standard", modelView: () => "EMPTY_SUCCESS_VIEW" }, execute: () => Promise.resolve({ ok: true }) }]);
    const invoker: DeepAgentInvoker = { invoke: ({ messages }, options) => {
      prompts.push(messages[0]?.content ?? "");
      const first = calls++ === 0;
      return Promise.resolve({ structuredResponse: first ? { invalid: true } : output, ...(first ? { toolExecutions: [{ callId: "tool-1", runId: options.runId, eventId: options.eventId, name: "lookup", input: {}, ok: false, error: "database unavailable: secret", startedAt: fixtureInstant, finishedAt: fixtureInstant }] } : {}) });
    } };
    const input = agentCoreInputFixture(); input.availableTools = [{ name: "lookup", description: "Lookup", inputSchema: {} }];
    const harness = new DeepAgentHarness({ invoker, registeredToolNames: new Set(["lookup"]), toolRegistry: registry, maxRepairs: 1 });
    await harness.run(input, new AbortController().signal);
    expect(prompts[1]).toContain("database unavailable: secret");
    expect(prompts[1]).not.toContain("EMPTY_SUCCESS_VIEW");
  });

  it("FR-5, FR-12: rejects the removed legacy output shape", () => {
    expect(() => AgentCoreOutputSchema.parse({ interpretation: { activeMotive: { description: "legacy" } }, action: output.action })).toThrow();
  });
  it("FR-13: removes regex constraints without removing a Tool field named pattern", () => {
    const schema = modelJsonSchema(z.object({ executeAt: z.iso.datetime({ offset: true }), pattern: z.string().min(1) }));
    expect(JSON.stringify(schema.properties)).toContain('"pattern"');
    expect(JSON.stringify((schema.properties as Record<string, unknown>).executeAt)).not.toContain('"pattern":');
  });
  it("FR-37: compacts prior Tool results while preserving the latest Tool batch", () => {
    const registry = new ToolRegistry([{ name: "web_archive_read", description: "read", schema: z.object({}), resultPolicy: { kind: "content-read", defaultRequestCharacters: 2_000, runCharacterBudget: 6_000 }, execute: () => Promise.resolve({ ok: true }) }]);
    const prior = new ToolMessage({ name: "web_archive_read", tool_call_id: "old", content: JSON.stringify({ ok: true, value: { snapshotId: "s1", offset: 0, text: "x".repeat(2_000), truncated: true } }) });
    const latest = new ToolMessage({ name: "web_page", tool_call_id: "new", content: JSON.stringify({ ok: true, value: { documents: [{ snapshotId: "s2", summary: "summary" }] } }) });
    const compacted = compactPriorToolMessages([prior, { type: "ai" }, latest], registry);
    const content = (compacted[0] as ToolMessage).content; if (typeof content !== "string") throw new Error("Expected compacted string content");
    expect(content).not.toContain("x".repeat(100)); expect(content).toContain("textCharacters: 2000"); expect(compacted[2]).toBe(latest);
  });
  it("NFR-7: summarizes model output type and provider finish reason for tracing", () => {
    expect(summarizeModelResponse({ content: "done", tool_calls: [{ name: "submit" }], response_metadata: { done_reason: "stop" } })).toEqual({ outputType: "tool-calls", outputCharacters: 4, toolCallCount: 1, toolNames: '["submit"]', finishReason: "stop" });
    expect(summarizeModelResponse({ content: "plain", response_metadata: {} })).toMatchObject({ outputType: "text", finishReason: "not-reported" });
    expect(summarizeModelResponse({ tool_calls: [{ name: "submit" }] })).toMatchObject({ outputType: "tool-calls", outputCharacters: 0, toolCallCount: 1 });
  });
  it("FR-11: returns domain output from the scripted harness", async () => {
    const harness = new ScriptedAgentHarness([output]);
    await expect(harness.run(agentCoreInputFixture(), new AbortController().signal)).resolves.toEqual(result);
  });

  it("FR-12, FR-30, FR-115: parses structured Deep Agent output", async () => {
    let prompt = "";
    const invoker: DeepAgentInvoker = { invoke: (input) => { prompt = input.messages[0]?.content ?? ""; return Promise.resolve({ structuredResponse: output }); } };
    const harness = new DeepAgentHarness({ invoker, registeredToolNames: new Set() });

    const input = agentCoreInputFixture();
    await expect(harness.run(input, new AbortController().signal)).resolves.toMatchObject(result);
    expect(prompt).not.toContain("memoryRetrievalTrace");
    expect(prompt).not.toContain("recentView"); expect(prompt).not.toContain("history marker"); expect(prompt).not.toContain("recentExperiences"); expect(prompt).not.toContain("recentAttempts"); expect(prompt).not.toContain("recentObservations");
  });

  it("FR-62, AC-18: excludes predictionContext from the MainAgent prompt", async () => {
    let prompt = "";
    const invoker: DeepAgentInvoker = { invoke: (input) => { prompt = input.messages[0]?.content ?? ""; return Promise.resolve({ structuredResponse: output }); } };
    const input = agentCoreInputFixture();
    input.predictionContext = {
      agentId: input.run.agentId,
      previousPrediction: {
        id: "prediction-1",
        createdAt: fixtureInstant,
        output: {
          predictions: { g1: { candidates: [{ feature: "語彙", content: "prediction marker", expectation: "medium", contextSummary: "文脈", rationale: "根拠" }] }, g2: { candidates: [] } },
          predictionEvaluations: [],
        }
      },
      memoryCandidates: []
    };
    await new DeepAgentHarness({ invoker, registeredToolNames: new Set() }).run(input, new AbortController().signal);
    expect(prompt).not.toContain("prediction-1");
    expect(prompt).not.toContain("prediction marker");
  });

  it("FR-33: does not duplicate registered Tools in the Agent input prompt", async () => {
    let prompt = ""; const invoker: DeepAgentInvoker = { invoke: (input) => { prompt = input.messages[0]?.content ?? ""; return Promise.resolve({ structuredResponse: output }); } };
    const input = agentCoreInputFixture(); input.availableTools = [{ name: "lookup", description: "Search", inputSchema: { type: "object", properties: { secretSchemaMarker: { type: "string" } } } }];
    await new DeepAgentHarness({ invoker, registeredToolNames: new Set(["lookup"]) }).run(input, new AbortController().signal);
    expect(prompt).not.toContain('"name":"lookup"'); expect(prompt).not.toContain("secretSchemaMarker");
  });

  it("NFR-4: warns but still invokes the provider when the estimated input exceeds the internal threshold", async () => {
    const warnings: string[] = []; const infos: { step: string; context: Record<string, unknown> | undefined }[] = []; let invoked = false;
    const logger = { child: () => logger, log: (level: string, step: string, context?: Record<string, unknown>) => { if (level === "warn") warnings.push(step); if (level === "info") infos.push({ step, context }); } };
    const invoker: DeepAgentInvoker = { invoke: () => { invoked = true; return Promise.resolve({ structuredResponse: output }); } };
    const input = agentCoreInputFixture(); input.observation = { ...input.observation, summary: "x".repeat(MAX_MODEL_INPUT_TOKENS * 4) };
    await expect(new DeepAgentHarness({ invoker, registeredToolNames: new Set(), logger }).run(input, new AbortController().signal)).resolves.toMatchObject(result);
    expect(invoked).toBe(true); expect(warnings).toContain("agent_core.model_input_budget_exceeded");
    expect(infos.some((info) => info.step === "agent_core.model_input_budget" && typeof info.context?.budgetComponents === "string")).toBe(true);
  });

  it("NFR-4: counts the system prompt, messages, Tool schemas, and output schema in the final input gate", () => {
    const input = agentCoreInputFixture();
    input.availableTools = [{ name: "lookup", description: "Search", inputSchema: { type: "object", properties: { query: { type: "string" } } } }];
    const budget = modelInputBudget(input, JSON.stringify({ input }));
    expect(budget.total).toBeLessThanOrEqual(MAX_MODEL_INPUT_TOKENS);
    expect(Object.keys(budget.components)).toEqual(["systemPrompt", "messages", "tools", "outputSchema"]);
    expect(modelInputBudget(input, "x".repeat(MAX_MODEL_INPUT_TOKENS * 4)).total).toBeGreaterThan(MAX_MODEL_INPUT_TOKENS);
  });
  it("NFR-4: keeps the model gate large enough for the configured 4,500-token context budget plus contracts", () => {
    expect(MAX_MODEL_INPUT_TOKENS).toBe(8_000);
    const reportedProductionInput = { systemPrompt: 418, messages: 2_722, tools: 2_009, outputSchema: 890 };
    expect(Object.values(reportedProductionInput).reduce((sum, value) => sum + value, 0)).toBeLessThanOrEqual(MAX_MODEL_INPUT_TOKENS);
  });
  it("NFR-5: budgets every concrete model call including accumulated Tool results", () => {
    const finalActionTool = { type: "function", function: { name: "submit_agent_action", parameters: z.toJSONSchema(AgentCoreOutputSchema) } };
    const small = modelCallInputBudget([{ role: "user", content: "hello" }], [finalActionTool]);
    const continuation = modelCallInputBudget([{ role: "user", content: "hello" }, { role: "tool", content: "あ".repeat(MAX_MODEL_INPUT_TOKENS * 5) }], []);
    expect(small.total).toBeLessThan(MAX_MODEL_INPUT_TOKENS);
    expect(Object.keys(small.components)).toEqual(["messages", "tools"]);
    expect(small.components.tools).toBeGreaterThan(0);
    expect(continuation.total).toBeGreaterThan(MAX_MODEL_INPUT_TOKENS);
  });
  it("NFR-5: rejects an invoker that exceeds the remaining model call budget", async () => {
    const input = agentCoreInputFixture(); input.limits.maxSteps = 1;
    const invoker: DeepAgentInvoker = { invoke: () => Promise.resolve({ structuredResponse: output, modelCalls: 2 }) };
    await expect(new DeepAgentHarness({ invoker, registeredToolNames: new Set() }).run(input, new AbortController().signal)).rejects.toMatchObject({ code: "EXTERNAL", cause: { modelCalls: 2 } });
  });
  it("FR-3, FR-9: returns targeted emotion appraisals and resolutions", async () => {
    let decisionInput = "";
    const appraisals = [{ emotion: "anger" as const, targetKind: "subject" as const, targetLabel: "アカ", causeLabel: "約束を破られた", sourceKinds: ["external" as const], intensity: 2 }, { emotion: "relief" as const, targetKind: "event" as const, targetLabel: "誤解の解消", sourceKinds: ["external" as const], intensity: 1 }];
    const invoker: DeepAgentInvoker = {
      invoke: (input) => { decisionInput = input.messages[0]?.content ?? ""; return Promise.resolve({ structuredResponse: { ...output, emotions: appraisals }, modelCalls: 1 }); }
    };
    const input = agentCoreInputFixture();
    const result = await new DeepAgentHarness({ invoker, registeredToolNames: new Set() }).run(input, new AbortController().signal);
    expect(decisionInput).not.toContain("recentView");
    expect(result.assessment).toEqual({ emotions: appraisals });
    expect(result.budget?.consumed.modelCalls).toBe(1);
  });

  it("FR-11, NFR-1: creates one Deep Agent and keeps consecutive run inputs and contexts isolated", async () => {
    let creations = 0; const calls: { messages: unknown; context: { runId: string; eventId: string } }[] = [];
    const assessmentModel = { bindTools: () => ({ invoke: () => Promise.resolve({ tool_calls: [{ id: "assessment", name: "submit_event_assessment", args: { meaning: "応答を求められた", feeling: "応えたい" } }] }) }) };
    const invoker = createOllamaDeepAgentInvoker({ baseUrl: "https://ollama.example", apiKey: "secret", model: "model", agentFactory: (options) => {
      creations += 1;
      expect(options.tools).toHaveLength(0);
      expect(options.responseFormat).toBeDefined();
      return { invoke: (input, invokeOptions) => { calls.push({ messages: input.messages, context: invokeOptions.context }); return Promise.resolve({ structuredResponse: output, messages: input.messages }); } };
    }, modelFactory: () => assessmentModel as unknown as ReturnType<NonNullable<Parameters<typeof createOllamaDeepAgentInvoker>[0]["modelFactory"]>> });
    const first = agentCoreInputFixture(); first.run.runId = "run-1"; first.run.eventId = "event-1"; first.observation.content = "first-only";
    const second = agentCoreInputFixture(); second.run.runId = "run-2"; second.run.eventId = "event-2"; second.observation.content = "second-only";
    const harness = new DeepAgentHarness({ invoker, registeredToolNames: new Set() });
    await harness.run(first, new AbortController().signal); await harness.run(second, new AbortController().signal);
    expect(creations).toBe(1); expect(calls.map(({ context }) => ({ runId: context.runId, eventId: context.eventId }))).toEqual([{ runId: "run-1", eventId: "event-1" }, { runId: "run-2", eventId: "event-2" }]);
    expect(JSON.stringify(calls[1]?.messages)).toContain("second-only"); expect(JSON.stringify(calls[1]?.messages)).not.toContain("first-only");
  });

  it("FR-129: production invoker copies the runtime subject into the tool context", async () => {
    let contextSubject: string | undefined;
    const invoker = createOllamaDeepAgentInvoker({ baseUrl: "https://ollama.example", apiKey: "secret", model: "model", agentFactory: () => ({ invoke: (_input, invokeOptions) => { contextSubject = invokeOptions.context.subjectId; return Promise.resolve({ structuredResponse: output, messages: [] }); } }), modelFactory: () => ({}) as never });
    const input = agentCoreInputFixture();
    input.personKnowingProfile = { subjectId: "peer-aka", basicCoverage: 0, topicBreadth: 0, topicDepth: 0, personModelCoverage: 0 };
    await new DeepAgentHarness({ invoker, registeredToolNames: new Set() }).run(input, new AbortController().signal);
    expect(contextSubject).toBe("peer-aka");
  });

  it("FR-6: passes presentation persona separately from experiential Self", async () => {
    let prompt = ""; const invoker: DeepAgentInvoker = { invoke: (input) => { prompt = input.messages[0]?.content ?? ""; return Promise.resolve({ structuredResponse: output }); } };
    const input = agentCoreInputFixture(); input.persona = { version: 1, identity: { displayName: "アオ" }, communication: { language: "ja", firstPerson: "僕", tone: ["明るい"], responseStyle: [], avoid: [] } };
    await new DeepAgentHarness({ invoker, registeredToolNames: new Set() }).run(input, new AbortController().signal);
    expect(prompt).toContain('"firstPerson":"僕"'); expect(agentCoreSystemPrompt).toContain("発話表現にだけ適用"); expect(agentCoreSystemPrompt).toContain("personaだけを事実、感情、Desireの根拠にしません");
  });

  it("NFR-5: reserves graph recursion steps for final structured output after bounded Tool use", async () => {
    let received: { recursionLimit: number; maxModelCalls: number; maxToolCalls: number } | undefined;
    const invoker: DeepAgentInvoker = { invoke: (_input, options) => {
      received = options;
      return Promise.resolve({ structuredResponse: output });
    } };
    const input = agentCoreInputFixture();
    input.limits = { ...input.limits, maxSteps: 27, maxToolCalls: 15 };
    await new DeepAgentHarness({ invoker, registeredToolNames: new Set() }).run(input, new AbortController().signal);
    expect(received).toMatchObject({ maxModelCalls: 27, maxExplorationModelCalls: 25, maxToolCalls: 15, recursionLimit: 256 });
  });

  it("NFR-5: recovers one final Action with collected Tool evidence after graph recursion stops exploration", async () => {
    const calls: { content: string; options: { recursionLimit: number; maxModelCalls: number; maxToolCalls: number } }[] = [];
    const graphError = Object.assign(new Error("Recursion limit of 54 reached without hitting a stop condition"), { name: "GraphRecursionError" });
    const toolExecution = { callId: "tool-1", runId: "run-1", eventId: "event-1", name: "lookup", input: { query: "dots" }, ok: true, result: { finding: "dotsは継続作業を行うエージェント" }, startedAt: fixtureInstant, finishedAt: fixtureInstant };
    const invoker: DeepAgentInvoker = { invoke: ({ messages }, options) => {
      calls.push({ content: messages[0]?.content ?? "", options });
      if (calls.length === 1) return Promise.reject(new DomainError("EXTERNAL", "Deep Agent invocation failed", { cause: { providerError: graphError, toolExecutions: [toolExecution], modelCalls: 3 } }));
      return Promise.resolve({ structuredResponse: output, modelCalls: 1 });
    } };
    const input = agentCoreInputFixture();
    input.limits = { ...input.limits, maxSteps: 4, maxToolCalls: 2 };
    input.availableTools = [{ name: "lookup", description: "Lookup", inputSchema: {} }];
    const recovered = await new DeepAgentHarness({ invoker, registeredToolNames: new Set(["lookup"]) }).run(input, new AbortController().signal);
    expect(recovered).toMatchObject({ output, toolExecutions: [toolExecution], budget: { consumed: { modelCalls: 4, toolCalls: 1 } } });
    expect(calls).toHaveLength(2);
    expect(calls[0]?.options).toMatchObject({ maxModelCalls: 4, maxExplorationModelCalls: 2, maxToolCalls: 2, recursionLimit: 256 });
    expect(calls[1]?.options).toMatchObject({ maxModelCalls: 1, maxExplorationModelCalls: 0, maxToolCalls: 0, recursionLimit: 8 });
    expect(calls[1]?.content).toContain("通常の探索は上限で停止しました");
    expect(calls[1]?.content).toContain("dotsは継続作業を行うエージェント");
  });

  it("FR-16: does not recover a string action for an autonomous Event", async () => {
    const input = agentCoreInputFixture();
    input.observation = { ...input.observation, kind: "internal", content: { targetKind: "idle", schedulerGenerated: true } };
    const harness = new DeepAgentHarness({
      invoker: { invoke: () => Promise.resolve({ structuredResponse: { desire: "応答したい", action: "respond" }, modelCalls: 1 }) },
      registeredToolNames: new Set(),
      maxRepairs: 0
    });
    await expect(harness.run(input, new AbortController().signal)).rejects.toMatchObject({ code: "VALIDATION" });
  });

  it("FR-88: maps an observed peer reply without exposing reply metadata to the model", async () => {
    const input = agentCoreInputFixture();
    input.observation = { ...input.observation, kind: "message-received", content: { senderKind: "peer", addressing: "observed" } };
    const harness = new DeepAgentHarness({
      invoker: { invoke: () => Promise.resolve({ structuredResponse: { action: { type: "respond", content: "そこは僕も同意する" } } }) },
      registeredToolNames: new Set()
    });
    await expect(harness.run(input, new AbortController().signal)).resolves.toMatchObject({ output: { action: { type: "respond", content: "そこは僕も同意する" } } });
  });

  it("FR-88: converts the compact model reply route to the ID-free Action contract", async () => {
    const assessmentModel = { bindTools: () => ({ invoke: () => Promise.resolve({ tool_calls: [] }) }) };
    const invoker = createOllamaDeepAgentInvoker({ baseUrl: "https://ollama.example", apiKey: "secret", model: "model", modelFactory: () => assessmentModel as unknown as ReturnType<NonNullable<Parameters<typeof createOllamaDeepAgentInvoker>[0]["modelFactory"]>>, agentFactory: () => ({ invoke: () => Promise.resolve({ structuredResponse: { actionType: "respond", content: "そこは僕も同意する", memories: [] } }) }) });
    await expect(invoker.invoke({ messages: [{ role: "user", content: "test" }] }, { signal: new AbortController().signal, recursionLimit: 8, maxModelCalls: 1, maxToolCalls: 0, agentId: "agent-a", runId: "run-a", eventId: "event-a", eventKind: "message-received" })).resolves.toMatchObject({ structuredResponse: { action: { type: "respond", content: "そこは僕も同意する" } } });
  });

  it("FR-14, FR-15: repairs invalid output once and then stops", async () => {
    let calls = 0; const toolCallLimits: number[] = []; const prompts: string[] = [];
    const invoker: DeepAgentInvoker = { invoke: ({ messages }, options) => {
      toolCallLimits.push(options.maxToolCalls); prompts.push(messages[0]?.content ?? "");
      const first = calls++ === 0;
      return Promise.resolve({ structuredResponse: first ? { invalid: true } : output, ...(first ? { toolExecutions: [{ callId: "tool-1", runId: options.runId, eventId: options.eventId, name: "lookup", input: { query: "dots" }, ok: true, result: { id: "memory-secret-1", finding: "dotsは継続作業を行うエージェント" }, startedAt: fixtureInstant, finishedAt: fixtureInstant }] } : {}) });
    } };
    const harness = new DeepAgentHarness({ invoker, registeredToolNames: new Set(["lookup"]), maxRepairs: 1 });
    const input = agentCoreInputFixture(); input.observation.summary = "dotsね、何ができるの？"; input.observation.content = { text: "dotsね、何ができるの？" }; input.availableTools = [{ name: "lookup", description: "Lookup", inputSchema: {} }];
    const repaired = await harness.run(input, new AbortController().signal); expect(repaired.output).toEqual(output); expect(repaired.toolExecutions).toHaveLength(1); expect(calls).toBe(2);
    expect(toolCallLimits[0]).toBeGreaterThan(0); expect(toolCallLimits[1]).toBe(0);
    expect(prompts[1]).toContain("構造化出力専用Toolを1件だけ"); expect(prompts[1]).toContain("actionType");
    expect(prompts[1]).toContain("dotsね、何ができるの？"); expect(prompts[1]).toContain("dotsは継続作業を行うエージェント"); expect(prompts[1]).not.toContain("memory-secret-1");
    const broken = new DeepAgentHarness({ invoker: { invoke: () => Promise.resolve({ structuredResponse: {} }) }, registeredToolNames: new Set(), maxRepairs: 1 });
    await expect(broken.run(agentCoreInputFixture(), new AbortController().signal)).rejects.toMatchObject({ code: "VALIDATION" });
  });

  it("FR-11, FR-12, FR-33, FR-34: registers operational Tools and the structured response format with one Deep Agent", async () => {
    const registry = new ToolRegistry([{ name: "lookup", description: "Lookup", schema: z.object({ query: z.string().min(1) }), resultPolicy: { kind: "standard" }, execute: () => Promise.resolve({ ok: true, value: {} }) }]);
    const assessmentModel = { bindTools: () => ({ invoke: () => Promise.resolve({ tool_calls: [{ id: "assessment", name: "submit_event_assessment", args: { emotions: [{ emotion: "curiosity", targetKind: "event", targetLabel: "会話", sourceKinds: ["external"], intensity: 2 }] } }] }) }) };
    let created = 0;
    const invoker = createOllamaDeepAgentInvoker({ baseUrl: "https://ollama.example", apiKey: "secret", model: "model", toolRegistry: registry, modelFactory: () => assessmentModel as unknown as ReturnType<NonNullable<Parameters<typeof createOllamaDeepAgentInvoker>[0]["modelFactory"]>>, agentFactory: (options) => {
      created += 1; expect(options.tools).toHaveLength(1); expect(options.responseFormat).toBeDefined();
      return { invoke: (input) => Promise.resolve({ structuredResponse: { emotions: [{ emotion: "joy", targetKind: "event", targetLabel: "挨拶", sourceKinds: ["external"], intensity: 2 }], actionType: "respond", content: "Hello" }, messages: input.messages }) };
    } });
    const input = agentCoreInputFixture(); input.availableTools = [...registry.definitions()];
    await expect(new DeepAgentHarness({ invoker, registeredToolNames: new Set(["lookup"]), maxRepairs: 1 }).run(input, new AbortController().signal)).resolves.toMatchObject({ assessment: { emotions: [{ emotion: "joy", targetLabel: "挨拶", intensity: 2 }] }, output, toolExecutions: [] });
    expect(created).toBe(1);
    expect(JSON.stringify(AgentCoreModelOutputJsonSchema)).not.toContain('"pattern"');
    const modelProperties = AgentCoreModelOutputJsonSchema.properties as Record<string, Record<string, unknown>>;
    expect(Object.keys(modelProperties)).toHaveLength(6);
    expect(Object.values(modelProperties).every(({ description }) => typeof description === "string" && description.length > 0)).toBe(true);
    expect(modelProperties).toMatchObject({ emotions: { maxItems: 3 }, emotionResolutions: { maxItems: 5 }, content: { maxLength: 6_000 }, recipient: { enum: ["user", "channel", "peer"] }, reason: { maxLength: 800 } });
    expect(modelProperties).not.toHaveProperty("mood"); expect(modelProperties).not.toHaveProperty("rememberContent");
    expect(modelProperties).not.toHaveProperty("concernOperation");
  });

  it("FR-35: rejects unknown tools before invoking the model", async () => {
    let called = false; const invoker: DeepAgentInvoker = { invoke: () => { called = true; return Promise.resolve({ structuredResponse: output }); } };
    const input = agentCoreInputFixture(); input.availableTools.push({ name: "unknown", description: "Unknown tool", inputSchema: {} });
    await expect(new DeepAgentHarness({ invoker, registeredToolNames: new Set() }).run(input, new AbortController().signal)).rejects.toMatchObject({ code: "VALIDATION" });
    expect(called).toBe(false);
  });

  it.each([false, true])("FR-14, FR-21: repairs unsupported wait for schedulerGenerated=%s", async (schedulerGenerated) => {
    const input = agentCoreInputFixture();
    input.observation.content = { schedulerGenerated, targetKind: "autonomy-review" };
    let calls = 0;
    const invoker: DeepAgentInvoker = { invoke: () => Promise.resolve({ structuredResponse: calls++ === 0 ? { ...output, action: { type: "wait", reason: "対話を待つ" } } : output }) };
    await expect(new DeepAgentHarness({ invoker, registeredToolNames: new Set(), maxRepairs: 1 }).run(input, new AbortController().signal)).resolves.toMatchObject(result);
    expect(calls).toBe(2);
  });

  it("FR-20, FR-21: accepts an Agent decision not to speak without coupling it to Tool use", async () => {
    const input = agentCoreInputFixture();
    input.observation.content = { schedulerGenerated: true, targetKind: "autonomy-review" };
    let calls = 0;
    const noAction = { ...output, action: { type: "no-external-action" as const, reason: "夜間で緊急性がない" } };
    const invoker: DeepAgentInvoker = { invoke: () => { calls += 1; return Promise.resolve({ structuredResponse: noAction }); } };
    await expect(new DeepAgentHarness({ invoker, registeredToolNames: new Set(), maxRepairs: 1 }).run(input, new AbortController().signal)).resolves.toMatchObject({ output: noAction });
    expect(calls).toBe(1);
  });

  it("FR-45, AC-7: rejects idle no-external-action and repairs it to a response", async () => {
    const input = agentCoreInputFixture();
    input.observation.kind = "internal";
    input.observation.content = { schedulerGenerated: true, targetKind: "idle" };
    let calls = 0;
    const invoker: DeepAgentInvoker = { invoke: () => Promise.resolve({ structuredResponse: calls++ === 0 ? { ...output, action: { type: "no-external-action" as const, reason: "夜間で緊急性がない" } } : { ...output, action: { type: "respond" as const, content: "まだ十分に確認できていないので、もう少し調べてから話します" } } }) };
    await expect(new DeepAgentHarness({ invoker, registeredToolNames: new Set(), maxRepairs: 1 }).run(input, new AbortController().signal)).resolves.toMatchObject({ output: { action: { type: "respond" } } });
    expect(calls).toBe(2);
  });

  it("FR-20, FR-38: accepts a user-facing response regardless of whether a Tool failed", async () => {
    const respond = { ...output, action: { type: "respond" as const, content: "調査できなかったことも含めて共有する" } };
    const invoker: DeepAgentInvoker = { invoke: () => Promise.resolve({ structuredResponse: respond, toolExecutions: [{ callId: "tool-1", runId: "run-1", eventId: "event-1", name: "lookup", input: {}, ok: false, error: "unavailable", startedAt: "2026-01-01T00:00:00.000Z", finishedAt: "2026-01-01T00:00:00.000Z" }] }) };
    await expect(new DeepAgentHarness({ invoker, registeredToolNames: new Set() }).run(agentCoreInputFixture(), new AbortController().signal)).resolves.toMatchObject({ output: respond });
  });

  it("NFR-5: normalizes provider errors, abort and timeout", async () => {
    const failure: DeepAgentInvoker = { invoke: () => Promise.reject(new Error("provider secret-key failed")) };
    await expect(new DeepAgentHarness({ invoker: failure, registeredToolNames: new Set() }).run(agentCoreInputFixture(), new AbortController().signal)).rejects.toMatchObject({ code: "EXTERNAL", message: "Agent provider failed" });
    const controller = new AbortController(); controller.abort();
    await expect(new DeepAgentHarness({ invoker: failure, registeredToolNames: new Set() }).run(agentCoreInputFixture(), controller.signal)).rejects.toMatchObject({ code: "ABORTED" });
    const pending: DeepAgentInvoker = { invoke: (_input, options) => new Promise((_resolve, reject) => { options.signal.addEventListener("abort", () => { reject(new Error("aborted", { cause: options.signal.reason })); }, { once: true }); }) };
    const input = agentCoreInputFixture(); input.limits.deadlineMs = 1;
    await expect(new DeepAgentHarness({ invoker: pending, registeredToolNames: new Set() }).run(input, new AbortController().signal)).rejects.toMatchObject({ code: "TIMEOUT" });
  });

  it("NFR-13: checks the configured cloud model without exposing authentication", async () => {
    const requests: string[] = [];
    const fetcher: typeof fetch = (input) => { requests.push(typeof input === "string" ? input : input instanceof URL ? input.href : input.url); return Promise.resolve(new Response(JSON.stringify({ models: [{ name: "cloud-model" }] }), { status: 200 })); };
    await expect(checkOllamaChatCapability({ baseUrl: "https://ollama.example", apiKey: "secret", model: "cloud-model" }, fetcher)).resolves.toBeUndefined();
    expect(String(requests[0])).not.toContain("secret");
    await expect(checkOllamaChatCapability({ baseUrl: "https://ollama.example", apiKey: "secret", model: "missing" }, fetcher)).rejects.toMatchObject({ code: "VALIDATION" });
    const cloudFetcher: typeof fetch = () => Promise.resolve(new Response(JSON.stringify({ models: [] }), { status: 200 }));
    await expect(checkOllamaChatCapability({ baseUrl: "https://ollama.example", apiKey: "secret", model: "kimi-k2.6:cloud" }, cloudFetcher)).resolves.toBeUndefined();
  });

  it("FR-129: passes the runtime-bound current subject to the invoker tool context", async () => {
    const input = agentCoreInputFixture();
    input.personKnowingProfile = { subjectId: "peer-aka", basicCoverage: 0, topicBreadth: 0, topicDepth: 0, personModelCoverage: 0 };
    let subjectId: string | undefined;
    const invoker: DeepAgentInvoker = { invoke: (_input, options) => { subjectId = options.subjectId; return Promise.resolve({ structuredResponse: output, toolExecutions: [] }); } };
    await new DeepAgentHarness({ invoker, registeredToolNames: new Set() }).run(input, new AbortController().signal);
    expect(subjectId).toBe("peer-aka");
  });

  it("FR-12, FR-22: describes Interaction decisions without duplicating the output schema", () => {
    expect(agentCoreSystemPrompt).toContain("役割:");
    expect(agentCoreSystemPrompt).not.toContain("構造化出力専用Tool");
    expect(agentCoreSystemPrompt).not.toContain("最小引数例");
    expect(agentCoreSystemPrompt).toContain("schedule_taskが実際に利用可能な場合だけ");
    expect(responseSkill).toContain("## idle");
    expect(agentCoreSystemPrompt).toContain("desire");
    expect(agentCoreSystemPrompt).not.toContain("waitは返しません");
    expect(agentCoreSystemPrompt).not.toContain("Toolを使うかどうかと、ユーザーへ発話するかどうかは独立");
    expect(agentCoreSystemPrompt).not.toContain("Toolは必要な最小回数だけ");
    expect(responseSkill).toContain("未返信や返答待ち");
    expect(responseSkill).toContain("必ず`respond`");
    expect(responseSkill).toContain("no-external-action");
    expect(agentCoreSystemPrompt).not.toContain("recentAttempts");
    expect(responseSkill).toContain("内部用語、Tool名、ID");
    expect(responseSkill).toContain("通常2〜3文・120文字以内");
    expect(responseSkill).toContain("説明・比較・手順を求められた場合だけ長くする");
  });
});
