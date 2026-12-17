import type { Feeling, ProcessState } from "../domain/contracts.js";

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

/** Builds the observable process state used for saturation and affect. */
export function buildProcessState(input: ProcessStateInput): ProcessState {
  let activityStreak = 0;
  let lastIntention: string | undefined;
  for (let index = input.recent.length - 1; index >= 0; index -= 1) {
    const intention = readIntention(input.recent[index]?.result);
    if (intention === undefined) break;
    if (lastIntention === undefined) {
      lastIntention = intention;
      activityStreak = 1;
    } else if (intention === lastIntention) {
      activityStreak += 1;
    } else break;
  }
  let continuousEngagement = input.eventKind === "message-received" ? 1 : 0;
  if (continuousEngagement > 0) {
    for (let index = input.recent.length - 1; index >= 0; index -= 1) {
      if (input.recent[index]?.eventKind !== "message-received") break;
      continuousEngagement += 1;
    }
  }
  const total = input.recent.length + 1;
  const selfInitiated = input.recent.filter((row) => row.eventKind === "internal").length + (input.eventKind === "internal" ? 1 : 0);
  return {
    activityStreak,
    ...(lastIntention === undefined ? {} : { lastIntention }),
    continuousEngagement,
    selfInitiatedRatio: total === 0 ? 0 : selfInitiated / total,
    toolCallLoad: input.recent.reduce((sum, row) => sum + toolCount(row.tools), 0)
  };
}

export type BackgroundFeeling = { readonly emotion: Feeling[number]["emotion"]; readonly intensity: number };

/** Small process changes are deliberately amplified into background affect. */
export function processStateFeeling(state: ProcessState | undefined, currentIntention: string | undefined): readonly BackgroundFeeling[] {
  if (state === undefined) return [];
  const feelings: BackgroundFeeling[] = [];
  if (currentIntention !== undefined && state.lastIntention === currentIntention) {
    const streak = state.activityStreak + 1;
    if (streak >= 2) feelings.push({ emotion: "boredom", intensity: Math.min(5, streak - 1) });
  }
  if (state.continuousEngagement >= 3 && state.selfInitiatedRatio <= 0.25) {
    feelings.push({ emotion: "anger", intensity: state.continuousEngagement >= 5 ? 2 : 1 });
  }
  if (state.toolCallLoad >= 8) feelings.push({ emotion: "boredom", intensity: 1 });
  return feelings;
}
