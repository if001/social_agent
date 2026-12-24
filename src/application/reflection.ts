import { z } from "zod";

import { AgentStateSchema, ConcernChangeSchema, ConcernMotiveKindsSchema, CurrentConcernFocusSchema, EpisodicMemorySchema, MemoryIntentSchema, MemoryIntentTargetSchema, MemoryPerspectiveSchema, PersistedSelfSchema, PersonBasicFieldSchema, PersonModelChangeSchema, SelfSchema, DomainError, type ToolExecutionRecord } from "../domain/contracts.js";
import { EmotionEpisodeViewSchema } from "../domain/emotion.js";
import { parseNormalizedModelOutput } from "../domain/model-output-normalizer.js";
import { SelfChangeReflectorOutputSchema, SelfChangeSchema } from "./self-change.js";
import { AgentSubstrateSchema, SubstrateViewSchema } from "./substrate.js";

const Id = z.string().trim().min(1);
const Text = z.string().trim().min(1).max(16_000);
const ReflectionTargetSnapshotSchema = z.object({
  self: PersistedSelfSchema,
  state: AgentStateSchema,
  events: z.array(z.object({ id: Id, occurredAt: z.iso.datetime({ offset: true }), summary: Text })),
  memories: z.array(EpisodicMemorySchema)
});

const RelationshipModelAspectSchema = z.object({
  summary: z.string().trim().min(1).max(1000)
}).strict();
export const RelationshipTargetSchema = z.object({
  subjectId: Id,
  aspects: z.object({
    character: RelationshipModelAspectSchema.optional(),
    values: RelationshipModelAspectSchema.optional(),
    communicationStyle: RelationshipModelAspectSchema.optional(),
    boundaries: RelationshipModelAspectSchema.optional(),
    stance: RelationshipModelAspectSchema.optional()
  }).strict()
}).strict();
export const ReflectionInputSchema = z.object({
  reflectionId: Id,
  agentId: Id,
  // The exclusive upper bound is captured before selecting Events.  It is
  // retained with the Session so retry and the next Session cannot mix in
  // Events that arrived while Reflection was running.  Older stored Sessions
  // predate this field and remain readable.
  eventWindowEnd: z.iso.datetime({ offset: true }).optional(),
  expectedVersion: z.number().int().nonnegative(),
  self: PersistedSelfSchema,
  state: AgentStateSchema,
  relationshipTargets: z.array(RelationshipTargetSchema).optional(),
  events: z.array(z.object({ id: Id, occurredAt: z.iso.datetime({ offset: true }), summary: Text, subjects: z.array(Id).optional() })).min(0),
  reviewScope: z.literal("person-review").optional(),
  memories: z.array(EpisodicMemorySchema),
  /** Semantic state changes inside the fixed Reflection Event window. */
  stateChanges: z.array(z.object({ id: Id.optional(), target: Text, operation: Text })).optional(),
  substrate: z.union([SubstrateViewSchema, AgentSubstrateSchema]).optional(),
  recentSelfChange: SelfChangeSchema.optional(),
  /** ID-free EmotionEpisode snapshot at Reflection start. */
  emotionEpisodes: z.array(EmotionEpisodeViewSchema).max(12).optional(),
  /** Runtime-selected Reconciliation anchors are appended once to the
   * canonical Session snapshot so out-of-window anchors remain audited. */
  reconciliationAnchors: z.array(EpisodicMemorySchema).optional(),
  /** Runtime-bound target for one PersonBasic extraction unit. */
  personBasicTarget: z.object({ subjectId: Id, subjectKind: z.enum(["user", "peer"]), field: z.enum(["callName", "pronouns", "language", "timezone", "location", "occupation", "affiliation", "workStudyStatus", "livingSituation", "age"]), currentValue: z.string().trim().min(1).max(400).optional(), lastConfirmedAt: z.iso.datetime({ offset: true }).optional() }).strict().optional(),
  /** Exact post-pass input snapshots live only on the parent Session. */
  targetSnapshots: z.record(z.string(), ReflectionTargetSnapshotSchema).optional()
});
export type ReflectionInput = z.infer<typeof ReflectionInputSchema>;
export const ReflectionMemoryBatchSchema = z.object({
  batchIndex: z.number().int().nonnegative(),
  events: z.array(z.object({ id: Id, occurredAt: z.iso.datetime({ offset: true }), summary: Text })).min(1).max(16)
}).strict();
export type ReflectionMemoryBatch = z.infer<typeof ReflectionMemoryBatchSchema>;export const ReflectionTargetStatusSchema = z.enum(["pending", "completed", "failed", "blocked"]);
export const ReflectionPlanSchema = z.object({
  memory: ReflectionTargetStatusSchema,
  reconciliation: ReflectionTargetStatusSchema.default("pending"),
  self: ReflectionTargetStatusSchema,
  relationship: ReflectionTargetStatusSchema,
  concern: ReflectionTargetStatusSchema,
  personBasic: ReflectionTargetStatusSchema.default("pending"),
  selfChange: ReflectionTargetStatusSchema.default("pending"),
  errors: z.array(z.object({ target: z.enum(["memory", "reconciliation", "self", "relationship", "concern", "personBasic", "selfChange"]), message: z.string().trim().min(1).max(16_000) })).default([])
}).strict();
export type ReflectionPlan = z.infer<typeof ReflectionPlanSchema>;


/** A Reflection Session's maintenance targets.  These are deliberately not Agent
 * actions: every target may only return a persisted long-term-state delta. */
export const ReflectionTargetSchema = z.enum(["memory", "reconciliation", "person-basic", "concern", "relationship", "self", "self-change"]);
export type ReflectionTarget = z.infer<typeof ReflectionTargetSchema>;
export type PersonBasicExtractionUnit = {
  readonly subjectId: string;
  readonly subjectKind: "user" | "peer";
  readonly field: z.infer<typeof PersonBasicFieldSchema>;
  readonly currentValue?: string;
  readonly lastConfirmedAt?: string;
  readonly memories: ReflectionInput["memories"];
};
const targetOrder: readonly ReflectionTarget[] = ["memory", "reconciliation", "person-basic", "concern", "relationship", "self", "self-change"];

/**
 * A Memory Reflector chooses reusable experience and its direct evidence.
 * Storage policy (purpose) is intentionally derived by the
 * commit layer rather than asking the model to repeat it.
 */
export const ReflectionMemoryIntentSchema = z.object({
  content: MemoryIntentSchema.shape.content.describe("今後の検索と判断に再利用する、固定Event窓から分かる具体的で短い経験の要点"),
  target: MemoryIntentTargetSchema.describe("この経験を保存するMemory kind。必ず episodic / semantic / self-related / common-ground のいずれかを正確に指定する。perspective の self / user や Relationship / Concern は指定しない"),
  perspective: MemoryPerspectiveSchema.describe("userは対話相手について確認できた事実、selfはAgent自身の探索・行動・判断から得た経験として保存する。根拠EventとsubjectはRuntimeが固定Event窓から解決する")
}).strict();
export const MemoryReflectorOutputSchema = z.object({
  memories: z.array(ReflectionMemoryIntentSchema).max(4).describe("今後の判断に再利用する、根拠Eventを選別済みのMemoryIntent。最大4件まで返す。候補が5件以上なら、今後の判断への影響と根拠の強さで上位4件だけを選び、残りは次回のReflectionへ回す。保存不要なら空配列")
}).strict();
export type ReflectionMemoryIntent = z.infer<typeof ReflectionMemoryIntentSchema>;

/**
 * Runtime-owned Formation resolver.  The model supplies only a candidate in
 * natural language; this resolver is the sole place that binds it to the
 * fixed Event window.  A candidate with no lexical support is an ordinary
 * no-op, never a model retry.
 */
export function resolveFormationEvidence(candidate: Pick<ReflectionMemoryIntent, "content">, events: readonly Pick<ReflectionInput["events"][number], "id" | "summary">[]): readonly string[] {
  const terms = new Set(candidate.content.split(/[\s、。,.!?！？「」()（）]+/).filter((term) => term.length >= 2));
  const scored = events.map((event) => ({ id: event.id, score: [...terms].filter((term) => event.summary.includes(term)).length }));
  return scored.filter(({ score }) => score > 0).sort((left, right) => right.score - left.score || left.id.localeCompare(right.id)).slice(0, 16).map(({ id }) => id);
}
export const MemoryReconciliationChangeSchema = z.object({
  operation: z.enum(["keep", "update", "split"]).describe("keepは維持、updateは確認・訂正・弱化、splitは混在した長期Memoryを二つの独立Memoryに分ける。episodicは必ずkeep"),
  content: MemoryIntentSchema.shape.content.optional().describe("updateまたはsplit後に残す、将来の検索に使う短いMemory本文。keepでは省略"),
  split: z.array(z.object({ content: MemoryIntentSchema.shape.content }).strict()).min(2).max(2).optional().describe("operation=splitのときだけ、元Memoryから分けて新規作成する二つの本文")
}).strict().superRefine((value, context) => {
  if (value.operation === "update" && value.content === undefined) context.addIssue({ code: "custom", path: ["content"], message: "update requires content" });
  if (value.operation === "split" && value.split === undefined) context.addIssue({ code: "custom", path: ["split"], message: "split requires two memories" });
});
export const MemoryReconciliationOutputSchema = z.object({
  changes: z.array(MemoryReconciliationChangeSchema).max(1).describe("Runtimeが暗黙に束縛した一件のanchor Memoryの再検討結果。anchor・根拠Event・関連MemoryのIDは出力しない。変更不要ならkeepを一件だけ返す")
}).strict();
export const ConcernReflectorOutputSchema = z.object({
  concernChange: z.discriminatedUnion("operation", [
    z.object({ operation: z.literal("update"), intent: z.enum(["refine", "shorten", "correct", "reframe"]).describe("更新方針。refine=より具体化、shorten=短い核へ整理、correct=対象の誤りを訂正、reframe=別角度へ捉え直す"), reason: z.string().trim().min(1).max(400).describe("更新方針を選んだ理由。ID、status、実行手順は書かない") }).strict(),
    z.object({ operation: z.literal("deactivate"), closeReason: z.enum(["satisfied", "abandoned", "superseded", "stagnant", "bored", "stale"]).describe("終了理由。満足ならsatisfied、価値喪失ならabandoned、別の関心へ置換ならsuperseded、停滞ならstagnant、退屈ならbored、古くなったならstale") }).strict()
  ]).optional().describe("現在のactive Concern 1件に対する、複数Eventにわたる、一つの関心対象への変更方針。会話ログや調査記録を複製しない。省略=keep、update=更新方針、deactivate=終了。focus/motiveKindsの具体化はConcernLifecycle.updateが行う")
}).strict();
export const RelationshipReflectorOutputSchema = z.object({
  personModelChanges: z.array(PersonModelChangeSchema).max(5)
}).strict().superRefine((value, context) => {
  const aspects = value.personModelChanges.map(({ aspect }) => aspect);
  if (new Set(aspects).size !== aspects.length) context.addIssue({ code: "custom", path: ["personModelChanges"], message: "aspects must be unique" });
});
export const PersonBasicClaimOutputSchema = z.object({
  value: z.string().trim().min(1).max(400).describe("対象fieldに対する実際の値。名前なら呼ぶ名前、仕事なら役割、住まいなら場所。推測やIDを含めない")
}).strict();
export const PersonBasicReflectorOutputSchema = z.object({ claim: PersonBasicClaimOutputSchema.optional() }).strict();
export const SelfReflectorOutputSchema = z.object({
  self: SelfSchema.optional().describe("十分なMemory根拠がある場合だけの完全なSelf")
}).strict();
export function hasSelfChangeInput(input: Pick<ReflectionInput, "stateChanges">): boolean {
  return (input.stateChanges ?? []).some(({ target }) => target === "self" || target === "concerns" || target === "relationships");
}

export const ReflectionTargetOutputSchema = z.union([MemoryReflectorOutputSchema, MemoryReconciliationOutputSchema, ConcernReflectorOutputSchema, RelationshipReflectorOutputSchema, PersonBasicReflectorOutputSchema, SelfReflectorOutputSchema, SelfChangeReflectorOutputSchema]);

export interface TargetedReflectionModel {
  reflect(target: ReflectionTarget, input: ReflectionInput, signal: AbortSignal): Promise<ReflectorResult>;
}
export type ReflectorResult = { readonly output: unknown; readonly toolExecutions: readonly ToolExecutionRecord[] };

export interface TargetedReflectionRepository {
  load(reflectionId: string, agentId: string): Promise<ReflectionInput | undefined>;
  refresh(input: ReflectionInput): Promise<ReflectionInput>;
  reconciliationInput?(input: ReflectionInput): Promise<ReflectionInput>;
  beginTarget(input: ReflectionInput, target: ReflectionTarget): Promise<"pending" | "completed">;
  /** PersonBasic extraction units. Each unit is one Memory and one model call. */
  personBasicUnits?(input: ReflectionInput): Promise<readonly PersonBasicExtractionUnit[]>;
  memoryBatches(input: ReflectionInput): Promise<readonly ReflectionMemoryBatch[]>;
  beginMemoryBatch(input: ReflectionInput, batch: ReflectionMemoryBatch): Promise<"pending" | "completed">;
  commitMemoryBatch(input: ReflectionInput, batch: ReflectionMemoryBatch, result: ReflectorResult): Promise<void>;
  failMemoryBatch(input: ReflectionInput, batch: ReflectionMemoryBatch, error: unknown): Promise<void>;
  completeMemoryTarget(input: ReflectionInput): Promise<void>;
  commitTarget(input: ReflectionInput, target: ReflectionTarget, output: unknown): Promise<void>;
  completeTarget?(input: ReflectionInput, target: ReflectionTarget): Promise<void>;
  failTarget(input: ReflectionInput, target: ReflectionTarget, error: unknown): Promise<void>;
  blockTarget(input: ReflectionInput, target: ReflectionTarget): Promise<void>;
  complete(input: ReflectionInput): Promise<void>;
  fail?(input: ReflectionInput, error: unknown): Promise<void>;
}

/**
 * Runs a Session as dependent maintenance passes.  A failed target is retained
 * for a later Session; only its downstream dependants are blocked this time.
 */
export class TargetedReflection {
  constructor(private readonly repository: TargetedReflectionRepository, private readonly model: TargetedReflectionModel) {}

  async process(reflectionId: string, agentId: string, signal: AbortSignal, targets?: readonly ReflectionTarget[]): Promise<void> {
    let input = await this.repository.load(reflectionId, agentId);
    if (input === undefined) return;
    let memoryReady = true;
    let integrationReady = true;
    const runTargets = targets === undefined ? targetOrder : targetOrder.filter((target) => targets.includes(target));
    for (const target of runTargets) {
      // Older repository adapters intentionally do not provide reconciliation;
      // keeping it optional preserves their Formation-only contract.
      if (target === "reconciliation" && this.repository.reconciliationInput === undefined) continue;
      if (!memoryReady) { await this.repository.blockTarget(input, target); continue; }
      if ((target === "person-basic" || target === "self" || target === "concern" || target === "relationship" || target === "self-change") && !integrationReady) { await this.repository.blockTarget(input, target); continue; }
      // A retry skips durable completed targets, but must still read their
      // effects before the next pending target decides from this Session.
      const targetInput = target === "reconciliation" && this.repository.reconciliationInput !== undefined ? await this.repository.reconciliationInput(input) : input;
      if (await this.repository.beginTarget(targetInput, target) === "completed") {
        input = await this.repository.refresh(input);
        continue;
      }
      if (target === "person-basic" && this.repository.personBasicUnits !== undefined) {
        for (const unit of await this.repository.personBasicUnits(input)) {
          const unitInput = { ...input, memories: unit.memories, personBasicTarget: { subjectId: unit.subjectId, subjectKind: unit.subjectKind, field: unit.field, ...(unit.currentValue === undefined ? {} : { currentValue: unit.currentValue }), ...(unit.lastConfirmedAt === undefined ? {} : { lastConfirmedAt: unit.lastConfirmedAt }) } };
          try {
            const result = await this.model.reflect(target, unitInput, signal);
            this.#validateTargetOutput(target, result.output, unitInput);
            await this.repository.commitTarget(unitInput, target, result);
            input = await this.repository.refresh(input);
          } catch (error) {
            await this.repository.failTarget(unitInput, target, error);
            integrationReady = false;
            break;
          }
        }
        if (integrationReady) await this.repository.completeTarget?.(input, target);
        continue;
      }
      if (target === "relationship") {
        for (const relationshipTarget of input.relationshipTargets ?? []) {
          const targetInput = { ...input, relationshipTargets: [relationshipTarget] };
          try {
            const result = await this.model.reflect(target, targetInput, signal);
            this.#validateTargetOutput(target, result.output, targetInput);
            await this.repository.commitTarget(targetInput, target, result);
            input = await this.repository.refresh(input);
          } catch (error) {
            await this.repository.failTarget(targetInput, target, error);
            integrationReady = false;
            break;
          }
        }
        if (integrationReady) await this.repository.completeTarget?.(input, target);
        continue;
      }
      if (target === "self-change" && !hasSelfChangeInput(input)) {
        await this.repository.commitTarget(input, target, { output: {}, toolExecutions: [] });
        input = await this.repository.refresh(input);
        continue;
      }
      if (target === "memory") {
        for (const batch of await this.repository.memoryBatches(input)) {
          if (await this.repository.beginMemoryBatch(input, batch) === "completed") continue;
          const batchInput = { ...input, events: batch.events };
          try {
            const result = await this.model.reflect("memory", batchInput, signal);
            this.#validateTargetOutput("memory", result.output, batchInput);
            await this.repository.commitMemoryBatch(input, batch, result);
            input = await this.repository.refresh(input);
          } catch (error) {
            await this.repository.failMemoryBatch(input, batch, error);
            await this.repository.failTarget(input, "memory", error);
            memoryReady = false;
            break;
          }
        }
        if (memoryReady) { await this.repository.completeMemoryTarget(input); input = await this.repository.refresh(input); }
        continue;
      }
      if (target === "reconciliation") {
        // The Runtime selects every anchor before the model runs.  Each call
        // receives one bound anchor, so the model never has to name a Memory
        // (nor an Event) in its structured output.
        for (const anchor of targetInput.memories) {
          const anchorInput = { ...targetInput, memories: [anchor] };
          try {
            const result = await this.model.reflect(target, anchorInput, signal);
            this.#validateTargetOutput(target, result.output, anchorInput);
            await this.repository.commitTarget(anchorInput, target, result);
            input = await this.repository.refresh(input);
          } catch (error) {
            await this.repository.failTarget(anchorInput, target, error);
            integrationReady = false;
            break;
          }
        }
        if (integrationReady) await this.repository.completeTarget?.(input, target);
        continue;
      }
      try {
        const result = await this.model.reflect(target, targetInput, signal);
        this.#validateTargetOutput(target, result.output, targetInput);
        await this.repository.commitTarget(targetInput, target, result);
        input = await this.repository.refresh(input);
      } catch (error) {
        await this.repository.failTarget(input, target, error);
        if (target === "concern" || target === "person-basic") integrationReady = false;
      }
    }
    await this.repository.complete(input);
  }

  #validateTargetOutput(target: ReflectionTarget, raw: unknown, input: ReflectionInput): void {
    if (target === "reconciliation") {
      const output = parseNormalizedModelOutput(MemoryReconciliationOutputSchema, raw);
      if (input.memories.length !== 1) throw new DomainError("VALIDATION", "Memory Reconciliation requires one Runtime-bound anchor");
      const anchor = input.memories[0];
      if (anchor === undefined) throw new DomainError("VALIDATION", "Memory Reconciliation anchor was not loaded");
      for (const change of output.changes) {
        if (anchor.kind === "episodic" && change.operation !== "keep") throw new DomainError("VALIDATION", "Episodic Memory is immutable during Reconciliation");
      }
    } else if (target === "concern") {
      parseNormalizedModelOutput(ConcernReflectorOutputSchema, raw);
    } else if (target === "person-basic") {
      parseNormalizedModelOutput(PersonBasicReflectorOutputSchema, raw);
    } else if (target === "self") {
      parseNormalizedModelOutput(SelfReflectorOutputSchema, raw);
    } else if (target === "self-change") {
      parseNormalizedModelOutput(SelfChangeReflectorOutputSchema, raw);
    } else if (target === "memory") {
      parseNormalizedModelOutput(MemoryReflectorOutputSchema, raw);
    }
    else parseNormalizedModelOutput(RelationshipReflectorOutputSchema, raw);
  }
}
