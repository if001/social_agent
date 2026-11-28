import { toolName } from "./model-response.js";
import { tool, type ToolRuntime } from "langchain";
import { z } from "zod";
import type { ToolRegistry } from "../../application/tool-registry.js";
import { projectToolInput } from "../../application/tool-registry.js";
import { DomainError, type AgentCoreInput, type ToolExecutionRecord } from "../../domain/contracts.js";
import { errorLogContext, noopLogger, type Logger } from "../../observability/logger.js";
import { modelJsonSchema } from "./model-json-schema.js";

export class ToolExecutionCollector {
  count = 0;
  modelCallCount = 0;
  structuredOutputFailed = false;
  contentReadCharacters = 0;
  contentReadReservedCharacters = 0;
  skillReadReservedCharacters = 0;
  contentReadLimitReached = false;
  /** Runtime-bound parent for derive; never rendered to the model. */
  concernDueFocusId: string | undefined;
  /** Runtime-only signal evidence selected with the parent Concern. */
  concernDueEvidenceMemoryIds: readonly string[] | undefined;
  readonly concernDueFocusedIds = new Set<string>();
  readonly executions: ToolExecutionRecord[] = [];
}

export function filterModelToolsAfterLimits<T>(tools: readonly T[], operationalToolNames: ReadonlySet<string>, contentReadToolNames: ReadonlySet<string>, toolLimitReached: boolean, contentReadLimitReached: boolean): T[] {
  if (!toolLimitReached && !contentReadLimitReached) return [...tools];
  return tools.filter((candidate) => {
    const name = toolName(candidate);
    if (name === undefined) return true;
    if (toolLimitReached && operationalToolNames.has(name)) return false;
    return !(contentReadLimitReached && contentReadToolNames.has(name));
  });
}

function contentTextCharacters(value: unknown): number {
  if (Array.isArray(value)) return value.reduce((total: number, item) => total + contentTextCharacters(item), 0);
  if (typeof value !== "object" || value === null) return 0;
  return Object.entries(value).reduce((total, [key, item]) => total + (["content", "text", "markdown", "snippet"].includes(key) && typeof item === "string" ? item.length : contentTextCharacters(item)), 0);
}

function concernProposalPermission(targetKind: string | undefined, input: Record<string, unknown>): string | undefined {
  if (targetKind === undefined) return undefined;
  const operation = input.operation;
  if (operation !== "create" && operation !== "derive") return undefined;
  const allowed = operation === "create" ? [] : ["concern-due"];
  if (!allowed.includes(targetKind)) return `concern_propose operation '${operation}' is not allowed for ${targetKind}; allowed Event kinds are ${allowed.join(", ")}`;
  if (operation === "derive" && input.sourceConcernId !== undefined) return "derive must not specify a Concern ID; Runtime binds the parent Concern";
  return undefined;
}

export type DeepAgentToolRunContext = {
  readonly agentId: string;
  readonly runId: string;
  readonly eventId: string;
  readonly eventKind?: AgentCoreInput["observation"]["kind"];
  readonly eventTargetKind?: string | undefined;
  readonly maxModelCalls: number;
  /** Model calls available for exploration. The remaining calls are reserved
   * for the Tool-free structured-output protocol and its one repair. */
  readonly maxExplorationModelCalls: number;
  readonly maxToolCalls: number;
  readonly signal: AbortSignal;
  readonly collector: ToolExecutionCollector;
  readonly transport?: AgentCoreInput["run"]["transport"];
  readonly concernDueFocusId?: string | undefined;
  readonly concernDueEvidenceMemoryIds?: string[] | undefined;
};

export const DeepAgentToolRunContextSchema = z.object({
  agentId: z.string().min(1),
  runId: z.string().min(1),
  eventId: z.string().min(1),
  eventKind: z.enum(["message-received", "user-message", "tool-result", "time", "external", "internal", "system"]).optional(),
  eventTargetKind: z.string().min(1).optional(),
  maxModelCalls: z.number().int().positive(),
  maxExplorationModelCalls: z.number().int().nonnegative(),
  maxToolCalls: z.number().int().nonnegative(),
  signal: z.custom<AbortSignal>((value) => value instanceof AbortSignal),
  collector: z.instanceof(ToolExecutionCollector),
  transport: z.object({ hop: z.number().int().nonnegative(), expiresAt: z.string(), replyTo: z.string().optional() }).optional(),
  concernDueFocusId: z.string().min(1).optional(),
  concernDueEvidenceMemoryIds: z.array(z.string().min(1)).max(16).optional()
});

export function createDeepAgentToolRunContext(options: Omit<DeepAgentToolRunContext, "collector" | "maxModelCalls" | "maxExplorationModelCalls"> & { readonly maxModelCalls?: number; readonly maxExplorationModelCalls?: number }): DeepAgentToolRunContext {
  const maxModelCalls = options.maxModelCalls ?? 8;
  return {
    ...options,
    maxModelCalls,
    maxExplorationModelCalls: Math.min(maxModelCalls, options.maxExplorationModelCalls ?? maxModelCalls),
    collector: Object.assign(new ToolExecutionCollector(), { concernDueFocusId: options.concernDueFocusId, concernDueEvidenceMemoryIds: options.concernDueEvidenceMemoryIds === undefined ? undefined : [...options.concernDueEvidenceMemoryIds] })
  };
}

export type DeepAgentRunTool = { invoke(input: Record<string, unknown>, config?: unknown): Promise<unknown> };

/** A model-facing failure view. Raw provider/HTTP text stays only in audit. */
export function failureView(name: string, error: unknown): { readonly category: string; readonly message: string; readonly nextStep: string } {
  const text = typeof error === "string" ? error : error instanceof Error ? error.message : "";
  if (/timeout|aborted/i.test(text)) return { category: "external-unavailable", message: "外部取得サービスが今回利用できない。この会話中に同じ経路を繰り返しても新しい根拠は増えない。", nextStep: "取得済みの根拠で判断するか、別の関心へ移る" };
  if (/HTTP (?:5\d\d)|request failed|external/i.test(text)) return { category: "external-unavailable", message: "外部取得サービスが今回利用できない。この会話中に同じ経路を繰り返しても新しい根拠は増えない。", nextStep: "取得済みの根拠で判断するか、別の関心へ移る" };
  if (/HTTP 403|permission|forbidden/i.test(text)) return { category: "access-unavailable", message: "この経路ではアクセスできない情報だった。今回のAgent行動だけでは取得できない。", nextStep: "別の公開根拠を探すか、この情報なしで判断する" };
  if (/HTTP 404|not found/i.test(text)) return { category: "not-found", message: "指定した情報は見つからなかった。", nextStep: "別の検索語やURLへ変えるか、得られた根拠で判断する" };
  if (/too large|limit|budget/i.test(text)) return { category: "run-limit", message: "今回の読取り範囲ではこれ以上の取得はできない。", nextStep: "すでに得た範囲で判断する" };
  return { category: "tool-failure", message: `${name} は今回の入力では結果を返せなかった。`, nextStep: "入力または方法を変えるか、得られた根拠で判断する" };
}

async function executeDeepAgentTool(registry: ToolRegistry, name: string, rawInput: Record<string, unknown>, context: DeepAgentToolRunContext, now: () => Date, baseLogger: Logger, modelResultProjection?: (name: string, value: unknown) => unknown): Promise<string> {
    context.collector.count += 1;
    const callId = `tool-${String(context.collector.count)}`;
    const startedAt = now().toISOString();
    const logger = baseLogger.child({ agentId: context.agentId, eventId: context.eventId, runId: context.runId, toolCallId: callId, toolName: name });
    logger.log("info", "tool.started");
    if (context.signal.aborted) {
      const finishedAt = now().toISOString();
      context.collector.executions.push({ callId, runId: context.runId, eventId: context.eventId, name, input: rawInput, ok: false, error: "Tool execution aborted", startedAt, finishedAt });
      throw new DomainError("ABORTED", "Tool execution aborted");
    }
    if (context.collector.count > context.maxToolCalls) {
      const finishedAt = now().toISOString();
      const error = "Tool call limit reached. No more Tools can be used for this task.";
      context.collector.executions.push({ callId, runId: context.runId, eventId: context.eventId, name, input: rawInput, ok: false, error, startedAt, finishedAt });
      logger.log("warn", "tool.completed", { ok: false, errorCode: "TOOL_CALL_LIMIT", elapsedMs: Date.parse(finishedAt) - Date.parse(startedAt) });
      return JSON.stringify({ ok: false, errorCode: "TOOL_CALL_LIMIT_REACHED", error, requiredNextStep: "Use the information already obtained and return the final Action now." });
    }
    if (name === "concern_propose") {
      const error = concernProposalPermission(context.eventTargetKind, rawInput);
      if (error !== undefined) {
        const finishedAt = now().toISOString();
        context.collector.executions.push({ callId, runId: context.runId, eventId: context.eventId, name, input: rawInput, ok: false, error, startedAt, finishedAt });
        logger.log("warn", "tool.completed", { ok: false, errorCode: "CONCERN_OPERATION_NOT_ALLOWED", elapsedMs: Date.parse(finishedAt) - Date.parse(startedAt) });
        return JSON.stringify({ ok: false, errorCode: "CONCERN_OPERATION_NOT_ALLOWED", error, requiredNextStep: "Use the Concern operation allowed for this Event, or continue the current Concern without proposing one." });
      }
      if (rawInput.operation === "derive" && context.eventTargetKind === "concern-due" && context.collector.concernDueFocusId === undefined) {
        const finishedAt = now().toISOString();
        const error = "Runtime did not bind a Focus Concern for this concern-due Event";
        context.collector.executions.push({ callId, runId: context.runId, eventId: context.eventId, name, input: rawInput, ok: false, error, startedAt, finishedAt });
        logger.log("warn", "tool.completed", { ok: false, errorCode: "CONCERN_DUE_BINDING_MISSING", elapsedMs: Date.parse(finishedAt) - Date.parse(startedAt) });
        return JSON.stringify({ ok: false, errorCode: "CONCERN_DUE_BINDING_MISSING", error });
      }
    }
    const policy = registry.resultPolicy(name);
    const requestedContentCharacters = policy?.kind === "content-read" ? (typeof rawInput.maxCharacters === "number" ? rawInput.maxCharacters : policy.defaultRequestCharacters) : 0;
    const skillRead = name === "skill_read";
    if (policy?.kind === "content-read" && skillRead) {
      if (context.collector.skillReadReservedCharacters + requestedContentCharacters > policy.runCharacterBudget) {
        const finishedAt = now().toISOString(); const error = "Skill read limit reached. No more skills can be read for this task.";
        context.collector.executions.push({ callId, runId: context.runId, eventId: context.eventId, name, input: rawInput, ok: false, error, startedAt, finishedAt });
        logger.log("warn", "tool.completed", { ok: false, errorCode: "CONTEXT_BUDGET", elapsedMs: Date.parse(finishedAt) - Date.parse(startedAt) });
        return JSON.stringify({ ok: false, errorCode: "CONTENT_READ_LIMIT_REACHED", error, requiredNextStep: "Use the information already obtained and return the final Action now." });
      }
      context.collector.skillReadReservedCharacters += requestedContentCharacters;
    } else if (policy?.kind === "content-read") {
      if (context.collector.contentReadReservedCharacters + requestedContentCharacters > policy.runCharacterBudget) {
        context.collector.contentReadLimitReached = true;
        const finishedAt = now().toISOString(); const error = "Content read limit reached. No more content can be read for this task.";
        context.collector.executions.push({ callId, runId: context.runId, eventId: context.eventId, name, input: rawInput, ok: false, error, startedAt, finishedAt });
        logger.log("warn", "tool.completed", { ok: false, errorCode: "CONTEXT_BUDGET", elapsedMs: Date.parse(finishedAt) - Date.parse(startedAt) });
        return JSON.stringify({ ok: false, errorCode: "CONTENT_READ_LIMIT_REACHED", error, requiredNextStep: "Use the information already obtained and return the final Action now." });
      }
      context.collector.contentReadReservedCharacters += requestedContentCharacters;
    }
    const signature = JSON.stringify({ tool: name, input: projectToolInput(rawInput) });
    const repeatedInRun = context.collector.executions.some((execution) => JSON.stringify({ tool: execution.name, input: projectToolInput(execution.input) }) === signature);
    if (repeatedInRun) {
      const finishedAt = now().toISOString();
      const error = "This exact Tool and input were already used in this Run; its result is already available";
      context.collector.executions.push({ callId, runId: context.runId, eventId: context.eventId, name, input: rawInput, ok: false, error, startedAt, finishedAt });
      logger.log("warn", "tool.completed", { ok: false, errorCode: "REPEATED_INPUT", elapsedMs: Date.parse(finishedAt) - Date.parse(startedAt) });
      return JSON.stringify({ ok: false, errorCode: "REPEATED_INPUT", error, requiredNextStep: "Use the result already returned in this Run, change the input or Tool if new information is needed, or return the final Action." });
    }
    try {
      const transport = context.transport === undefined ? undefined : { hop: context.transport.hop, expiresAt: context.transport.expiresAt, ...(context.transport.replyTo === undefined ? {} : { replyTo: context.transport.replyTo }) };
      const result = await registry.execute(name, rawInput, { agentId: context.agentId, runId: context.runId, eventId: context.eventId, toolCallId: callId, idempotencyKey: `${context.runId}:${callId}`, ...(transport === undefined ? {} : { transport }), ...(context.eventTargetKind === "concern-due" && context.collector.concernDueFocusId !== undefined ? { concernDue: { focusConcernId: context.collector.concernDueFocusId, evidenceMemoryIds: context.collector.concernDueEvidenceMemoryIds ?? [] } } : {}) }, context.signal);
      const finishedAt = now().toISOString();
      if (result.ok) {
        if (policy?.kind === "content-read") context.collector.contentReadCharacters += contentTextCharacters(result.value);
        if (name === "concern_due_focus" && typeof result.value === "object" && result.value !== null && typeof (result.value as Record<string, unknown>).concernId === "string") {
          const focusId = (result.value as Record<string, unknown>).concernId;
          if (typeof focusId === "string") {
            context.collector.concernDueFocusId = focusId;
            const evidenceMemoryIds = (result.value as Record<string, unknown>).evidenceMemoryIds;
            context.collector.concernDueEvidenceMemoryIds = Array.isArray(evidenceMemoryIds)
              ? evidenceMemoryIds.filter((id): id is string => typeof id === "string")
              : undefined;
            context.collector.concernDueFocusedIds.add(focusId);
          }
        }
        const storedResult = name === "concern_propose" && rawInput.operation === "derive" && context.collector.concernDueFocusId !== undefined && typeof result.value === "object" && result.value !== null
          ? { ...result.value as Record<string, unknown>, proposal: { ...rawInput, sourceConcernId: context.collector.concernDueFocusId, evidenceMemoryIds: context.collector.concernDueEvidenceMemoryIds } }
          : result.value;
        context.collector.executions.push({ callId, runId: context.runId, eventId: context.eventId, name, input: rawInput, ok: true, ...(storedResult === undefined ? {} : { result: storedResult }), startedAt, finishedAt });
      }
      else context.collector.executions.push({ callId, runId: context.runId, eventId: context.eventId, name, input: rawInput, ok: false, error: result.error ?? "Tool failed", startedAt, finishedAt });
      logger.log(result.ok ? "info" : "warn", "tool.completed", { ok: result.ok, elapsedMs: Date.parse(finishedAt) - Date.parse(startedAt) });
      return JSON.stringify(result.ok && result.value !== undefined && modelResultProjection !== undefined
        ? { ...result, value: modelResultProjection(name, result.value) }
        : result.ok ? result : { ok: false, failure: failureView(name, result.error) });
    } catch (error) {
      const finishedAt = now().toISOString();
      const message = error instanceof Error ? error.message : "Tool failed";
      context.collector.executions.push({ callId, runId: context.runId, eventId: context.eventId, name, input: rawInput, ok: false, error: message, startedAt, finishedAt });
      logger.log("error", "tool.failed", { ...errorLogContext(error), elapsedMs: Date.parse(finishedAt) - Date.parse(startedAt) });
      return JSON.stringify({ ok: false, failure: failureView(name, error) });
    }
}

export function createDeepAgentTools(registry: ToolRegistry, now: () => Date = () => new Date(), baseLogger: Logger = noopLogger, modelResultProjection?: (name: string, value: unknown) => unknown): readonly DeepAgentRunTool[] {
  return registry.registered().map((registered) => tool(async (rawInput, runtime: ToolRuntime<unknown, DeepAgentToolRunContext>) => {
    const context = DeepAgentToolRunContextSchema.parse(runtime.context);
    return executeDeepAgentTool(registry, registered.name, rawInput as Record<string, unknown>, context, now, baseLogger, modelResultProjection);
  }, { name: registered.name, description: registered.description, schema: modelJsonSchema(registered.schema) }));
}
