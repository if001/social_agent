import type { ProcessState } from "../domain/contracts.js";
import type { EmotionAppraisal } from "../domain/emotion.js";

export type ProcessStateInput = {
  readonly eventKind: string;
  readonly recent: readonly { readonly eventKind: string; readonly result: unknown; readonly tools: unknown }[];
};

function readIntention(result: unknown): string | undefined {
  if (typeof result !== "object" || result === null) return undefined;
  const output = (result as Record<string, unknown>).output;
  if (typeof output !== "object" || output === null) return undefined;
  const desire = (output as Record<string, unknown>).desire;
  if (typeof desire !== "object" || desire === null) return undefined;
  const intention = (desire as Record<string, unknown>).intention;
  return typeof intention === "string" && intention.trim() !== "" ? intention.slice(0, 64) : undefined;
}

function toolCount(tools: unknown): number {
  return Array.isArray(tools) ? tools.length : 0;
}

function stableJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stableJson).join(",")}]`;
  if (typeof value === "object" && value !== null) return `{${Object.entries(value as Record<string, unknown>).sort(([left], [right]) => left.localeCompare(right)).map(([key, item]) => `${JSON.stringify(key)}:${stableJson(item)}`).join(",")}}`;
  return JSON.stringify(value);
}

function repeatedToolCount(recent: ProcessStateInput["recent"]): number {
  const seen = new Set<string>();
  let repeated = 0;
  for (const row of recent) {
    if (!Array.isArray(row.tools)) continue;
    for (const value of row.tools) {
      if (typeof value !== "object" || value === null) continue;
      const tool = value as { readonly tool?: unknown; readonly input?: unknown; readonly result?: unknown; readonly error?: unknown };
      if (typeof tool.tool !== "string" || tool.error !== null && tool.error !== undefined) continue;
      const signature = [tool.tool, stableJson(tool.input), stableJson(tool.result)].join("\u0000");
      if (seen.has(signature)) repeated += 1;
      else seen.add(signature);
    }
  }
  return repeated;
}

/** Builds the observable process state used for saturation and affect. */
export function buildProcessState(input: ProcessStateInput): ProcessState {
  const window: string[] = [];
  for (let index = input.recent.length - 1; index >= 0; index -= 1) {
    const intention = readIntention(input.recent[index]?.result);
    if (intention === undefined || intention === "rest") continue;
    window.push(intention);
  }
  const lastIntention = window[0];
  let activityStreak = 0;
  if (lastIntention !== undefined) {
    for (const intention of window) {
      if (intention !== lastIntention) break;
      activityStreak += 1;
    }
  }
  const recentActivityCount = lastIntention === undefined ? 0 : window.filter((intention) => intention === lastIntention).length;
  const recentActivityShare = window.length === 0 ? 0 : recentActivityCount / window.length;
  const interruptionCount = window.length - recentActivityCount;
  const recentMessages = input.recent.filter((row) => row.eventKind === "message-received").length;
  const continuousEngagement = (input.eventKind === "message-received" ? 1 : 0) + recentMessages;
  const total = input.recent.length + 1;
  const selfInitiated = input.recent.filter((row) => row.eventKind === "internal").length + (input.eventKind === "internal" ? 1 : 0);
  return {
    activityStreak,
    recentActivityCount,
    recentActivityShare,
    interruptionCount,
    ...(lastIntention === undefined ? {} : { lastIntention }),
    continuousEngagement,
    selfInitiatedRatio: total === 0 ? 0 : selfInitiated / total,
    toolCallLoad: input.recent.reduce((sum, row) => sum + toolCount(row.tools), 0),
    repeatedToolCount: repeatedToolCount(input.recent)
  };
}

/**
 * ProcessState turns repeated behavior into target-directed appraisals.
 */
export function processStateEmotionAppraisals(state: ProcessState | undefined, currentIntention: string | undefined, currentFocus?: string): readonly EmotionAppraisal[] {
  if (state === undefined) return [];
  const appraisals: EmotionAppraisal[] = [];
  const activityLabel = currentFocus?.trim() || currentIntention || "現在の活動";
  if (currentIntention !== undefined && state.lastIntention === currentIntention) {
    const streak = state.activityStreak + 1;
    const activityCount = state.recentActivityCount + 1;
    const activityTotal = state.recentActivityCount + state.interruptionCount + 1;
    const activityShare = activityTotal === 0 ? 0 : activityCount / activityTotal;
    const byStreak = streak >= 2 ? Math.min(5, streak - 1) : 0;
    const byWindow = activityCount >= 4 && activityShare >= 0.6 ? Math.min(5, activityCount - 2) : 0;
    const intensity = Math.max(byStreak, byWindow);
    if (intensity > 0) appraisals.push({ emotion: "boredom", targetKind: "activity", targetLabel: activityLabel, causeLabel: "同じ意図の反復", sourceKinds: ["stimulation"], intensity });
  }
  if (state.continuousEngagement >= 3 && state.selfInitiatedRatio <= 0.25) {
    appraisals.push({ emotion: "anger", targetKind: "situation", targetLabel: "現在の会話の進み方", causeLabel: "受け身のやり取りが続いている", sourceKinds: ["relationship"], intensity: state.continuousEngagement >= 5 ? 2 : 1 });
  }
  if ((state.repeatedToolCount ?? 0) >= 2) appraisals.push({ emotion: "boredom", targetKind: "activity", targetLabel: activityLabel, causeLabel: "同じTool実行の反復", sourceKinds: ["stimulation"], intensity: 1 });
  return appraisals;
}
