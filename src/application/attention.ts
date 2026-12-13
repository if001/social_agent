import { AttentionCandidateSchema, AttentionWeightsSchema, type AttentionCandidate, type AttentionWeights, type Mood, type PersonBasicKnowledgeView } from "../domain/contracts.js";

export const defaultAttentionWeights: AttentionWeights = AttentionWeightsSchema.parse({});

const fieldPriority: Readonly<Record<string, number>> = {
  callName: 1,
  occupation: 0.9,
  location: 0.7,
  affiliation: 0.6,
  language: 0.5,
  timezone: 0.4,
  workStudyStatus: 0.5,
  pronouns: 0.3,
  livingSituation: 0.2,
  age: 0.1
};

const clamp = (value: number): number => Math.max(0, Math.min(1, value));
const level = (mood: Mood, emotion: string): number => clamp((mood.levels[emotion as keyof typeof mood.levels] ?? 0) / 20);

export type AttentionInput = {
  readonly weights?: AttentionWeights;
  readonly concernFocus?: string;
  readonly personBasic?: PersonBasicKnowledgeView;
  readonly memories?: readonly { readonly content: string; readonly occurredAt: string }[];
  readonly mood: Mood;
  readonly now: Date;
};

/** Ranks at most three ID-free attention candidates. It never decides Desire. */
export function rankAttentionCandidates(input: AttentionInput): readonly AttentionCandidate[] {
  const weights = AttentionWeightsSchema.parse(input.weights ?? defaultAttentionWeights);
  const anxiety = Math.max(level(input.mood, "anxiety"), level(input.mood, "vigilance"));
  const calm = Math.max(level(input.mood, "calm"), level(input.mood, "relief"), level(input.mood, "joy"));
  const boredom = level(input.mood, "boredom");
  const fields = input.personBasic?.fields ?? [];
  const statusOf = (field: string): string | undefined => fields.find((item) => item.field === field)?.status;
  const callNameKnown = statusOf("callName") === "known";
  const occupationKnown = statusOf("occupation") === "known";
  const locationKnown = statusOf("location") === "known";
  const stable = callNameKnown && (occupationKnown || locationKnown);
  const candidates: AttentionCandidate[] = [];

  if (input.concernFocus !== undefined && input.concernFocus.trim() !== "") {
    const score = weights.concern * (stable ? 1 : 0.25) + calm * (stable ? 0.2 : 0.05) - boredom * 0.15;
    candidates.push(AttentionCandidateSchema.parse({
      kind: "concern",
      label: input.concernFocus.slice(0, 240),
      reason: stable ? "相手の基本情報を知っているため、現在のConcernを進められる" : "相手をまだよく知らないため、Concernより相手理解を優先する",
      score: Number(score.toFixed(4))
    }));
  }

  const eligible = fields.filter(({ field, askPolicy }) => askPolicy !== "do-not-ask" && field !== "age");
  for (const field of eligible) {
    if (field.status === "known") continue;
    const priority = fieldPriority[field.field] ?? 0.2;
    const score = weights.gap * priority * (stable ? 0.4 : 1) + weights.stability * (stable ? 0 : 0.6) + anxiety * 0.25;
    candidates.push(AttentionCandidateSchema.parse({
      kind: "person-gap",
      label: field.field,
      reason: field.status === "stale" ? "基本情報が古い" : "基本情報がまだunknown",
      score: Number(score.toFixed(4))
    }));
  }

  for (const memory of input.memories ?? []) {
    const ageDays = Math.max(0, (input.now.getTime() - Date.parse(memory.occurredAt)) / 86_400_000);
    const recency = 1 / (1 + ageDays / 7);
    candidates.push(AttentionCandidateSchema.parse({
      kind: "person-memory",
      label: memory.content.slice(0, 240),
      reason: "相手に関する最近のMemory。予定・変化・未完了のhookを確認する",
      score: Number((weights.followup * recency + weights.novelty * recency * 0.4 + boredom * 0.2).toFixed(4))
    }));
  }

  return candidates.sort((left, right) => right.score - left.score || left.kind.localeCompare(right.kind) || left.label.localeCompare(right.label)).slice(0, 3);
}
