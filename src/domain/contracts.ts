import { z } from "zod";

import { StaticSubstrateProfileSchema, SubstrateViewSchema } from "../application/substrate.js";
import { EmotionCodes, MotiveKindCodes, motiveKindLabels } from "./agent-state-metadata.js";

const Id = z.string().min(1);
const Instant = z.iso.datetime({ offset: true });
const NaturalLanguage = z.string().trim().min(1).max(16_000);
export const CurrentSelfIdentitySchema = z.string().trim().min(1).max(600).describe("Agentが自分が誰であるかを表す現在の自己認識。出来事の履歴、現在のTask、今回のDesireは書かない");
export const CurrentDispositionSchema = z.string().trim().min(1).max(800).describe("価値を感じやすい対象と意味づけの持続的な傾向。今回の出来事の結論や実行計画は書かない");
export const CurrentSelfStorySchema = z.string().trim().min(1).max(600).describe("現在の自己理解・継続する役割・現在の変化を、2〜4文の現在形で表す。出来事の時系列、調査結果、Task名・ファイル名・channel名・実装名、日付、ID、現在のConcern、一時的なMood / Desire、commitmentsの重複は書かない。履歴はMemoryへ残す");
export const CurrentCommitmentSchema = z.string().trim().min(1).max(400).describe("Selfが長期に守りたいもの、続けたい関係、または譲りたくないことを一つだけ表す。出来事の履歴はMemory、実行日時と仕事はScheduled Task、継続的な関心はConcern、今回のDesireは書かない");
export const CurrentCommitmentsSchema = z.array(CurrentCommitmentSchema).max(12).describe("全Eventで参照する、守りたいもの・続けたい関係・譲りたくないことからなる現在のCommitmentsの完全な配列。今回の差分や優先順位ではなく、残す全項目を最大12件で返す");
/**
 * Stored Self is deliberately more permissive than the model-facing writer.
 * A deployment can contain Self written before the current output bounds were
 * introduced; reading it must not stop ordinary Event processing.  Every
 * writer still uses SelfSchema below, so newly persisted values converge on
 * the bounded shape without silently rewriting old state during a read.
 */
export const PersistedCommitmentsSchema = CurrentCommitmentsSchema;
export const CurrentRelationshipDescriptionSchema = z.string().trim().min(1).max(400).describe("このAgentから見た相手の人物像と現在の関係理解を2〜4文で表す。価値観・関心、考え方、コミュニケーションの好み、信頼性・境界、現在の距離感だけを書き、約束・依頼・未完了Task、日付・期限・予定、個別Event、調査結果、Task名・ファイル名・channel名、現在のConcern、一時的なMood / Desire、Agent自身の行動計画は書かない。未確認は断定せず「〜と理解している」と書く");
export const ConcernFocusSchema = z.string().trim().min(1).max(160).describe("複数Eventにわたり残る一つの関心対象。初見で意味が分かる具体的な対象を1文で書く。会話内の略語・造語・引用語は説明なしに使わない。検証・調査・理解などの行動は含めない。また、手順、日時、採点方法、結果、根拠、会話ログ、配送先は含めない。");
export const MotiveKindSchema = z.enum(MotiveKindCodes);
export type MotiveKind = z.infer<typeof MotiveKindSchema>;
const MotiveKindOptionsDescription = MotiveKindCodes.map((code) => `\`${code}\`（${motiveKindLabels[code]}）`).join("、");
export const ConcernMotiveKindsSchema = z.array(MotiveKindSchema).min(1).max(3).describe(`focusの対象に対しての動作。1〜3件選ぶ。先頭を主motiveとし、本当に並立する場合だけ追加する。許可値: ${MotiveKindOptionsDescription}。curiosityを既定値にせず、既存の仮説・検証・合意・関係・約束がある場合は対応するmotiveを優先する。根拠の詳細や今回の行為は含めない`);
const PersistedConcernMotiveKindsSchema = ConcernMotiveKindsSchema;
const PersistedConcernFocusSchema = ConcernFocusSchema;
export const DesireFocusSchema = z.string().trim().min(1).max(240).describe("今回働きかけたい具体的な対象。Action、Tool、配送先、根拠の詳細は含めない");
export const DesireIntentionSchema = z.enum(["understand", "verify", "explore", "express", "challenge", "connect", "protect", "play", "rest"]).describe("今回のDesireの向き。必ず英語のenum値 understand / verify / explore / express / challenge / connect / protect / play / rest のいずれかを返し、日本語ラベルは返さない");
export type DesireIntention = z.infer<typeof DesireIntentionSchema>;
export const AgentDesireSchema = z.object({
  focus: DesireFocusSchema,
  intention: DesireIntentionSchema.describe("今回そのfocusに対してしたいこと。understand / verify / explore / express / challenge / connect / protect / play / rest の英語値だけを使う。Action、Tool、配送先はここで決めない")
}).strict().describe("今回のEventだけにおける、focusと意図からなる現在のDesire");
export type AgentDesire = z.infer<typeof AgentDesireSchema>;
const AgentContent = z.string().trim().min(1).max(6_000).describe("外部へ届ける唯一の本文。既定は2文以内・120文字以内。明示的な説明・比較・手順・レポート要求がある場合だけ長くし、その場合も最初の2文で結論を言う");
const AgentReason = z.string().trim().min(1).max(800);
const AgentStateDescription = z.string().trim().min(1).max(800);
export const EmotionSchema = z.enum(EmotionCodes);
export type Emotion = z.infer<typeof EmotionSchema>;
export const AffectSchema = z.object({
  emotion: EmotionSchema.describe("今回の経験で生じた感情カテゴリ"),
  intensity: z.number().int().min(1).max(5).describe("今回の短期Feelingの強さ。1は弱く、5は非常に強い")
}).strict();
export type Affect = z.infer<typeof AffectSchema>;
export const EventFeeling = z.array(AffectSchema).min(1).max(3).superRefine((affects, context) => {
  if (new Set(affects.map(({ emotion }) => emotion)).size !== affects.length) context.addIssue({ code: "custom", message: "Feeling must not repeat an emotion" });
}).describe("今回のEventで今生じた短期Feeling。1〜3件の感情カテゴリと強度だけを返す。出来事、理由、願望、計画、Action、Moodは含めない");
export type Feeling = z.infer<typeof EventFeeling>;

export const AffectLevelSchema = z.number().min(0).max(100);
export const MoodSchema = z.object({
  updatedAt: Instant.describe("Moodを最後に減衰・加算した時刻"),
  levels: z.partialRecord(EmotionSchema, AffectLevelSchema).default({}).describe("感情カテゴリごとの減衰累積値。LLMは更新しない")
}).strict().describe("RuntimeがFeelingの減衰累積から決定論的に保つ持続的Mood");
export type Mood = z.infer<typeof MoodSchema>;
export const AffectDynamicsEntrySchema = z.object({ halfLifeMs: z.number().positive(), gain: z.number().nonnegative(), maxLevel: z.number().positive().max(100) }).strict();
export type AffectDynamicsEntry = z.infer<typeof AffectDynamicsEntrySchema>;
export const AffectDynamicsSchema = z.object({
  default: AffectDynamicsEntrySchema,
  emotions: z.partialRecord(EmotionSchema, AffectDynamicsEntrySchema.partial()).default({})
}).strict();
export type AffectDynamics = z.infer<typeof AffectDynamicsSchema>;
export const DefaultAffectDynamics: AffectDynamics = { default: { halfLifeMs: 21_600_000, gain: 1, maxLevel: 20 }, emotions: {} };

const SelfAspectSchema = z.object({
  character: z.string().trim().min(1).max(1000).optional(),
  values: z.string().trim().min(1).max(1000).optional(),
  communicationStyle: z.string().trim().min(1).max(1000).optional(),
  boundaries: z.string().trim().min(1).max(1000).optional(),
  commitments: CurrentCommitmentsSchema
}).strict();
export const PersistedSelfSchema = SelfAspectSchema.describe("永続化済みの現在Self");
export type PersistedSelf = z.infer<typeof PersistedSelfSchema>;

/** Model-facing and write-side Self contract. */
export const SelfSchema = SelfAspectSchema.describe("Agent自身の比較的安定した現在の自己認識。character / values / communicationStyle / boundariesをaspectとして扱い、省略aspectは保持する");
export type Self = z.infer<typeof SelfSchema>;

export const ConcernSchema = z.object({
  id: Id.describe("Concernを同一Agent内で識別する安定したID"),
  focus: ConcernFocusSchema,
  motiveKinds: ConcernMotiveKindsSchema,
  status: z.enum(["active", "inactive"]).describe("activeは現在の唯一の動機、inactiveは以前の関心の履歴")
}).describe("Agentが複数Eventにわたり持続して気に掛ける事項");
export type Concern = z.infer<typeof ConcernSchema>;

/** Model-facing and write-side Concern contract. */
export const CurrentConcernFocusSchema = ConcernFocusSchema;

export const ConcernCloseReasonSchema = z.enum(["satisfied", "abandoned", "superseded", "stagnant", "bored", "stale", "reset"]);
export type ConcernCloseReason = z.infer<typeof ConcernCloseReasonSchema>;

export const ConcernActivityKindSchema = z.enum(["baseline", "created", "derived", "reviewed", "focused", "deactivated", "presented"]);
export type ConcernActivityKind = z.infer<typeof ConcernActivityKindSchema>;

/**
 * Runtime-owned audit intent. The model never supplies activity IDs or
 * timestamps: persistence attaches those only when the State change commits.
 */
export const ConcernActivityIntentSchema = z.object({
  concernId: Id,
  kind: ConcernActivityKindSchema,
  eventId: Id,
  /** Only a derived Activity records lineage; this is never model supplied. */
  sourceConcernId: Id.optional(),
  evidenceMemoryIds: z.array(Id).min(1).max(8).optional()
}).strict().superRefine((value, context) => {
  if (value.kind === "derived") {
    if (value.sourceConcernId === undefined) context.addIssue({ code: "custom", path: ["sourceConcernId"], message: "derived Activity requires a sourceConcernId" });
    if (value.evidenceMemoryIds === undefined) context.addIssue({ code: "custom", path: ["evidenceMemoryIds"], message: "derived Activity requires signal Memory evidence" });
    return;
  }
  if (value.sourceConcernId !== undefined) context.addIssue({ code: "custom", path: ["sourceConcernId"], message: "only derived Activity may have a sourceConcernId" });
});
export type ConcernActivityIntent = z.infer<typeof ConcernActivityIntentSchema>;


export const RelationshipSchema = z.object({ subjectId: Id.describe("関係する相手を識別するID"), description: CurrentRelationshipDescriptionSchema }).describe("特定の相手の人物像と現在の関係理解");
export type Relationship = z.infer<typeof RelationshipSchema>;

export const AgentStateSchema = z.object({
  mood: MoodSchema,
  concerns: z.array(ConcernSchema),
  relationships: z.array(RelationshipSchema)
});
export type AgentState = z.infer<typeof AgentStateSchema>;
export const CurrentSelfSchema = z.object({
  agentId: Id,
  character: z.string().trim().min(1).max(1000).optional(),
  values: z.string().trim().min(1).max(1000).optional(),
  communicationStyle: z.string().trim().min(1).max(1000).optional(),
  boundaries: z.string().trim().min(1).max(1000).optional(),
  commitments: CurrentCommitmentsSchema,
  version: z.number().int().nonnegative()
}).strict();
export type CurrentSelf = z.infer<typeof CurrentSelfSchema>;
export const CurrentAgentStateSchema = AgentStateSchema.extend({ agentId: Id, updatedAt: Instant });
export type CurrentAgentState = z.infer<typeof CurrentAgentStateSchema>;

export const EpisodicMemorySchema = z.object({
  id: Id,
  summary: NaturalLanguage,
  subjects: z.array(Id),
  occurredAt: Instant,
  createdAt: Instant,
  // Maintenance passes need the storage kind to apply its update rule.  It is
  // optional for older persisted Reflection inputs.
  kind: z.enum(["episodic", "semantic", "self-related", "self-change", "common-ground"]).optional(),
  evidenceEventIds: z.array(Id).max(16).optional()
});
export type EpisodicMemory = z.infer<typeof EpisodicMemorySchema>;

export const EventAssessmentSchema = z.object({
  feeling: EventFeeling.optional()
}).strict().describe("今回のEvent処理終了時に残る短期的なFeeling。持続するMoodはRuntimeが算出する");
export type EventAssessment = z.infer<typeof EventAssessmentSchema>;




export const RunLimitsSchema = z.object({
  deadlineMs: z.number().int().positive(),
  maxSteps: z.number().int().min(1).max(100),
  maxToolCalls: z.number().int().min(0).max(100),
  maxAttempts: z.number().int().min(1).max(32)
});
export type RunLimits = z.infer<typeof RunLimitsSchema>;

export const AgentFamilySchema = z.object({
  id: Id,
  name: NaturalLanguage
});

export const BotPersonaSchema = z.object({
  version: z.literal(1),
  identity: z.object({ displayName: NaturalLanguage, description: NaturalLanguage.optional() }),
  communication: z.object({
    language: NaturalLanguage.default("ja"),
    firstPerson: NaturalLanguage,
    tone: z.array(NaturalLanguage).min(1).max(12),
    responseStyle: z.array(NaturalLanguage).max(12).default([]),
    avoid: z.array(NaturalLanguage).max(12).default([])
  })
});
export type BotPersona = z.infer<typeof BotPersonaSchema>;

export const AttentionWeightsSchema = z.object({
  name: z.number().min(0).max(2).default(1),
  basic: z.number().min(0).max(2).default(0.7),
  person: z.number().min(0).max(2).default(0.8),
  concern: z.number().min(0).max(2).default(0.6),
  breadth: z.number().min(0).max(2).default(0.35),
  depth: z.number().min(0).max(2).default(0.25),
  model: z.number().min(0).max(2).default(0.40),
  basicRamp: z.number().positive().max(2).default(0.6)
}).strict();
export type AttentionWeights = z.infer<typeof AttentionWeightsSchema>;

export const InitialPersonModelAspectConfigSchema = z.object({
  summary: z.string().trim().min(1).max(1000),
  confidence: z.enum(["confirmed", "inferred", "uncertain"]).default("confirmed")
}).strict();
export const InitialPersonModelConfigSchema = z.object({
  subjectId: Id,
  aspects: z.object({
    character: InitialPersonModelAspectConfigSchema.optional(),
    values: InitialPersonModelAspectConfigSchema.optional(),
    communicationStyle: InitialPersonModelAspectConfigSchema.optional(),
    boundaries: InitialPersonModelAspectConfigSchema.optional(),
    stance: InitialPersonModelAspectConfigSchema.optional()
  }).strict().refine((aspects) => Object.keys(aspects).length > 0, "at least one aspect is required")
}).strict();
export type InitialPersonModelConfig = z.infer<typeof InitialPersonModelConfigSchema>;

export const InitialSelfConfigSchema = z.object({
  version: z.literal(1),
  family: z.object({
    id: Id,
    name: NaturalLanguage
  }).strict(),
  agent: z.object({
    id: Id
  }).strict(),
  personModels: z.array(InitialPersonModelConfigSchema).min(1),
  commitments: CurrentCommitmentsSchema.default([]),
  initialState: z.object({
    mood: z.partialRecord(EmotionSchema, AffectLevelSchema).default({}),
    concerns: z.array(ConcernSchema).default([]),
    relationships: z.array(RelationshipSchema).default([])
  }).default({ mood: {}, concerns: [], relationships: [] }),
  affectDynamics: AffectDynamicsSchema.optional(),
  attention: AttentionWeightsSchema.optional(),
  substrate: StaticSubstrateProfileSchema.optional()
}).strict().superRefine((value, context) => {
  const selfModels = value.personModels.filter(({ subjectId }) => subjectId === value.agent.id);
  if (selfModels.length !== 1) context.addIssue({ code: "custom", path: ["personModels"], message: "exactly one self person model is required" });
  if (new Set(value.personModels.map(({ subjectId }) => subjectId)).size !== value.personModels.length) context.addIssue({ code: "custom", path: ["personModels"], message: "person model subjects must be unique" });
});
export type InitialSelfConfig = z.infer<typeof InitialSelfConfigSchema>;

/** Construct the initial persisted Self through the same bounded writer
 * contract used by Reflection.  Initialization and reset must never bypass
 * the output boundary merely because their source is YAML rather than an LLM. */
export function initialSelfFromConfig(config: InitialSelfConfig): Self {
  const self = config.personModels.find(({ subjectId }) => subjectId === config.agent.id);
  if (self === undefined) throw new Error(`Self person model is required: ${config.agent.id}`);
  const aspects = Object.fromEntries(Object.entries(self.aspects).filter(([aspect, value]) => aspect !== "stance" && value !== undefined).map(([aspect, value]) => [aspect, value?.summary]));
  return SelfSchema.parse({
    ...aspects,
    commitments: config.commitments
  });
}
/** `user-message` is retained solely to read records written before #062. */
export const EventKindSchema = z.enum(["message-received", "user-message", "tool-result", "time", "external", "internal", "system"]);
export const EventSchema = z.object({
  id: Id,
  agentId: Id,
  kind: EventKindSchema,
  occurredAt: Instant,
  payload: z.record(z.string(), z.unknown()),
  causationId: Id.optional(),
  correlationId: Id.optional()
});
export type DomainEvent = z.infer<typeof EventSchema>;

export const ScheduledTaskStatusSchema = z.enum(["scheduled", "running", "completed", "cancelled", "failed"]);
export const ScheduledTaskSchema = z.object({
  id: Id,
  agentId: Id,
  executeAt: Instant,
  instruction: NaturalLanguage,
  status: ScheduledTaskStatusSchema,
  attempt: z.number().int().nonnegative(),
  sourceEventId: Id,
  sourceRunId: Id,
  executionEventId: Id.optional(),
  createdAt: Instant,
  updatedAt: Instant
});
export type ScheduledTask = z.infer<typeof ScheduledTaskSchema>;

export const ObservationSchema = z.object({
  eventId: Id,
  summary: NaturalLanguage,
  facts: z.array(NaturalLanguage),
  observedAt: Instant,
  kind: EventKindSchema.optional(),
  actor: z.object({ id: Id, type: z.enum(["human", "agent", "tool", "system", "unknown"]) }).optional(),
  source: z.object({ type: z.enum(["terminal", "discord", "agent", "tool", "scheduler", "system", "unknown"]), id: Id.optional(), direct: z.boolean() }).optional(),
  content: z.unknown().optional(),
  context: z.record(z.string(), z.unknown()).optional(),
  provenance: z.record(z.string(), z.unknown()).optional(),
  causationId: Id.optional(),
  correlationId: Id.optional()
});
export type Observation = z.infer<typeof ObservationSchema>;

export const PersonModelAspectSchema = z.enum(["character", "values", "communicationStyle", "boundaries", "stance"]);
export type PersonModelAspect = z.infer<typeof PersonModelAspectSchema>;
export const PersonModelConfidenceSchema = z.enum(["confirmed", "inferred", "uncertain"]);
export type PersonModelConfidence = z.infer<typeof PersonModelConfidenceSchema>;
export const PersonModelRecordSchema = z.object({
  id: z.string().min(1),
  observerAgentId: z.string().min(1),
  subjectId: z.string().min(1),
  version: z.number().int().nonnegative(),
  createdAt: z.string(),
  updatedAt: z.string()
}).strict();
export type PersonModelRecord = z.infer<typeof PersonModelRecordSchema>;
export const PersonModelAspectRecordSchema = z.object({
  aspect: PersonModelAspectSchema,
  summary: z.string().trim().min(1).max(1000),
  confidence: PersonModelConfidenceSchema,
  updatedAt: z.string()
}).strict();
export type PersonModelAspectRecord = z.infer<typeof PersonModelAspectRecordSchema>;
export const PersonModelViewSchema = z.object({
  id: z.string().min(1),
  observerAgentId: z.string().min(1),
  subjectId: z.string().min(1),
  version: z.number().int().nonnegative(),
  aspects: z.array(PersonModelAspectRecordSchema).max(5)
}).strict();
export type PersonModelView = z.infer<typeof PersonModelViewSchema>;
export const PersonModelChangeSchema = z.object({
  aspect: PersonModelAspectSchema,
  summary: z.string().trim().min(1).max(1000),
  confidence: PersonModelConfidenceSchema,
  operation: z.enum(["upsert", "remove"])
}).strict();
export type PersonModelChange = z.infer<typeof PersonModelChangeSchema>;
export const PersonTopicClusterSchema = z.object({
  observerAgentId: z.string().min(1),
  subjectId: z.string().min(1),
  clusterId: z.string().min(1),
  centroid: z.array(z.number()).optional(),
  embeddingModel: z.string().optional(),
  embeddingDimension: z.number().int().positive().optional(),
  size: z.number().int().positive()
}).strict();
export type PersonTopicCluster = z.infer<typeof PersonTopicClusterSchema>;
export const PersonTopicAssignmentSchema = z.object({
  observerAgentId: z.string().min(1),
  subjectId: z.string().min(1),
  memoryId: z.string().min(1),
  clusterId: z.string().min(1)
}).strict();
export type PersonTopicAssignment = z.infer<typeof PersonTopicAssignmentSchema>;
export const PersonKnowingProfileSchema = z.object({
  subjectId: z.string().min(1),
  basicCoverage: z.number().min(0).max(1),
  topicBreadth: z.number().min(0).max(1),
  topicDepth: z.number().min(0).max(1),
  personModelCoverage: z.number().min(0).max(1)
}).strict();
export type PersonKnowingProfile = z.infer<typeof PersonKnowingProfileSchema>;
export const PersonBasicFieldSchema = z.enum([
  "callName", "pronouns", "language", "timezone", "location", "occupation", "affiliation", "workStudyStatus", "livingSituation", "age"
]);
export type PersonBasicField = z.infer<typeof PersonBasicFieldSchema>;
export const PersonBasicStatusSchema = z.enum(["unknown", "known", "stale"]);
export type PersonBasicStatus = z.infer<typeof PersonBasicStatusSchema>;
export const PersonBasicAskPolicySchema = z.enum(["natural", "if-relevant", "do-not-ask"]);
export type PersonBasicAskPolicy = z.infer<typeof PersonBasicAskPolicySchema>;
export function personBasicAskPolicy(field: PersonBasicField): PersonBasicAskPolicy {
  if (field === "callName" || field === "location" || field === "occupation" || field === "affiliation") return "natural";
  if (field === "age") return "do-not-ask";
  return "if-relevant";
}


export const AttentionCandidateSchema = z.object({
  kind: z.enum(["concern", "name-gap", "basic-gap", "person-depth"]),
  label: z.string().trim().min(1).max(240),
  reason: z.string().trim().min(1).max(400),
  score: z.number().finite()
}).strict();
export type AttentionCandidate = z.infer<typeof AttentionCandidateSchema>;
export const PersonBasicKnowledgeViewSchema = z.object({
  subjectKind: z.enum(["user", "peer"]),
  stable: z.boolean().default(false),
  fields: z.array(z.object({
    field: PersonBasicFieldSchema,
    status: PersonBasicStatusSchema,
    askPolicy: PersonBasicAskPolicySchema,
    value: z.string().trim().min(1).max(400).optional(),
    lastConfirmedAt: Instant.optional()
  }).strict()).max(10)
}).strict();
export type PersonBasicKnowledgeView = z.infer<typeof PersonBasicKnowledgeViewSchema>;

export function personBasicStable(fields: readonly { readonly field: PersonBasicField; readonly status: PersonBasicStatus }[]): boolean {
  const statusOf = (field: PersonBasicField): PersonBasicStatus | undefined => fields.find((item) => item.field === field)?.status;
  return statusOf("callName") === "known" && (statusOf("occupation") === "known" || statusOf("location") === "known");
}
export const MemorySchema = z.object({
  id: Id,
  agentId: Id,
  kind: z.enum(["episodic", "semantic", "self-related", "self-change", "common-ground"]),
  content: NaturalLanguage,
  occurredAt: Instant,
  createdAt: Instant,
  relatedSubjectIds: z.array(Id),
  evidenceEventIds: z.array(Id)
});
export type Memory = z.infer<typeof MemorySchema>;

export const BackgroundPhaseSchema = z.enum(["最初期", "初期", "中期", "最近"]);
export type BackgroundPhase = z.infer<typeof BackgroundPhaseSchema>;

export const BackgroundProfileSchema = z.object({
  nature: z.literal("AI"),
  createdBy: z.literal("if001"),
  origin: NaturalLanguage,
  purpose: NaturalLanguage,
  experienceScope: z.array(NaturalLanguage).min(1).max(12),
  values: z.array(NaturalLanguage).min(1).max(12),
  recurringTopics: z.array(NaturalLanguage).max(20),
  communicationHabits: z.array(NaturalLanguage).max(20)
}).strict();
export type BackgroundProfile = z.infer<typeof BackgroundProfileSchema>;

export const BackgroundExperienceSchema = z.object({
  id: Id,
  agentId: Id,
  occurredAt: Instant,
  phase: BackgroundPhaseSchema,
  place: NaturalLanguage,
  participants: z.array(NaturalLanguage).max(12),
  relationship: NaturalLanguage,
  action: NaturalLanguage,
  feeling: NaturalLanguage,
  outcome: NaturalLanguage,
  lesson: NaturalLanguage,
  importance: NaturalLanguage,
  tags: z.array(NaturalLanguage).min(1).max(12)
}).strict();
export type BackgroundExperience = z.infer<typeof BackgroundExperienceSchema>;

export const BackgroundExperienceFileSchema = z.object({
  version: z.literal(1),
  agentId: Id,
  profile: BackgroundProfileSchema,
  experiences: z.array(BackgroundExperienceSchema.omit({ agentId: true })).min(1)
}).strict();
export type BackgroundExperienceFile = z.infer<typeof BackgroundExperienceFileSchema>;

export const RetrievalSourceSchema = z.enum(["conversation", "background"]);
export type RetrievalSource = z.infer<typeof RetrievalSourceSchema>;
export const RetrievalSignalSchema = z.enum(["vector", "keyword", "subject", "recency"]);
export type RetrievalSignal = z.infer<typeof RetrievalSignalSchema>;
export const RetrievedItemSchema = z.object({
  source: RetrievalSourceSchema,
  id: Id,
  kind: z.string().min(1),
  content: NaturalLanguage,
  occurredAt: Instant,
  matchedBy: z.array(RetrievalSignalSchema),
  finalRank: z.number().int().positive()
});
export type RetrievedItem = z.infer<typeof RetrievedItemSchema>;

export const MemoryRetrievalTraceSchema = z.object({
  memoryId: Id,
  finalRank: z.number().int().positive(),
  matchedBy: z.array(z.enum(["vector", "keyword", "subject", "recency"])),
  kind: MemorySchema.shape.kind,
  selected: z.boolean(),
  exclusionReason: z.enum(["rank-limit", "category-diversity", "context-budget"]).optional()
});
export type MemoryRetrievalTrace = z.infer<typeof MemoryRetrievalTraceSchema>;

export const HistoryRoleSchema = z.enum(["user", "assistant", "peer"]);
export const HistoryMessageSchema = z.object({
  role: HistoryRoleSchema,
  content: z.string().trim().min(1).max(2_000).describe("要約していない発話本文。Tool結果や監査metadataは含めない"),
  occurredAt: Instant.describe("この発話の発生時刻")
}).strict().describe("直近の会話履歴。交互を前提とせず、assistantのみの履歴も許容する");
export type HistoryMessage = z.infer<typeof HistoryMessageSchema>;



const ResponseRecipient = z.enum(["user", "channel", "peer"]).describe("省略時はEventの発話元、又はRuntimeが束縛したConversationの相手へreplyする。userはowner userへのmention、channelは非mention通常投稿、peerは現在のpeerへreplyする。自律Eventのpeer開始先とidle再開先はRuntimeがallowlistとConversationから決め、LLMはBot表示名やIDを指定しない");
export const FinalActionSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("respond").describe("現在の会話相手へのreply、owner user向け発話、又は共有channelへの通常投稿として本文を一度だけ返す場合に選ぶ"), content: AgentContent.describe("唯一の外部発話本文。内部判断や管理情報を含めず、personaの発話表現を適用する"), recipient: ResponseRecipient.optional() }).strict().describe("本文一つと配送先一つだけを持つ応答。recipient省略時はEvent発話元へreplyし、同時に複数配送しない"),
  z.object({ type: z.literal("no-external-action").describe("今回は外部へ発話しないと判断した場合に選ぶ。idleの既定Actionにしない。peer/directでは会話目的が満たされ、新しい問い・事実・反論・依頼又は自分の動機がない時にも選べる。peer/observedではengage後にも、具体的な問い・実質的な差分・Concern又は約束の次行為・自発表現がなければ選べる"), reason: AgentReason.describe("今回は発話しない具体的理由。ユーザーからの返信待ちは理由にしてはならない。peer/direct又はpeer/observedでは、会話目的が満たされたこと又は具体的な発話動機がないことを示す") }).describe("外部発話を行わないAction")
]).describe("今回の動機に基づく最終行動");
export type FinalAction = z.infer<typeof FinalActionSchema>;
export const AgentActionSchema = FinalActionSchema;
export type AgentAction = FinalAction;

const ProposedConcernSchema = ConcernSchema.safeExtend({ focus: CurrentConcernFocusSchema, motiveKinds: ConcernMotiveKindsSchema });
const ProposedRelationshipSchema = RelationshipSchema.extend({ description: AgentStateDescription });
export const ConcernChangeSchema = z.discriminatedUnion("operation", [
  z.object({ operation: z.literal("upsert").describe("既存Concernを更新する"), concern: ProposedConcernSchema.describe("更新するConcernの完全な値") }),
  z.object({ operation: z.literal("deactivate").describe("既存Concernを過去の関心としてinactive化する"), id: Id.describe("inactive化するConcernのID") })
]).describe("Reflectionが既存Concernへ適用する変更。新規Concern形成はConcernLifecycle.createが担う。変更不要なら出力しない");
export const RelationshipChangeSchema = z.discriminatedUnion("operation", [
  z.object({ operation: z.literal("upsert").describe("Relationshipを追加または更新する"), relationship: ProposedRelationshipSchema.describe("追加または更新するRelationshipの完全な値") }),
  z.object({ operation: z.literal("remove").describe("Relationshipを削除する"), subjectId: Id.describe("削除するRelationshipの相手ID") })
]).describe("次のEventにも残すRelationshipの変更。変更不要なら出力しない");
export const MemoryPerspectiveSchema = z.enum(["user", "self"]).describe("このMemoryを誰の経験として保存するか。userは対話相手について確認できた事実、selfはAgent自身の探索・行動・判断から得た経験");
export const MemoryProposalSchema = z.object({
  content: z.string().trim().min(1).max(800).describe("出来事・得たこと・今後の意味が分かる、1〜2文の検索可能な経験テキスト。ユーザー事実と自分の探索経験を一つに混ぜない"),
  perspective: MemoryPerspectiveSchema
}).strict().describe("保存するMemoryの視点。単発のTool失敗は実行記録に残るため、繰り返された経験や次の方法を変える学びとして残る場合だけselfで提案する");
export type MemoryProposal = z.infer<typeof MemoryProposalSchema>;
export const AgentTurnSchema = z.object({
  desire: AgentDesireSchema,
  action: FinalActionSchema
}).strict();
export type AgentTurn = z.infer<typeof AgentTurnSchema>;

export const MemoryIntentTargetSchema = z.enum(["episodic", "semantic", "self-related", "common-ground"]).describe("保存先Memoryのkind。RelationshipやConcernは含めない");
export const MemoryIntentSchema = z.object({
  content: NaturalLanguage.describe("出来事・得たこと・今後の意味が分かる、次回以降の検索と判断で再利用する具体的で短い経験テキスト"),
  evidenceEventIds: z.array(Id).max(16).describe("このMemoryIntentの根拠となるEvent ID。入力に存在するIDだけを使う"),
  confidence: z.enum(["high", "medium", "low"]).describe("更新してよい確信度。確率値ではなく離散値"),
  target: MemoryIntentTargetSchema,
  perspective: MemoryPerspectiveSchema.default("self")
}).strict().describe("予測誤差や観測から作成・更新したいMemoryの意図。視点を明示し、operationや候補Indexは持たない");
export type MemoryIntent = z.infer<typeof MemoryIntentSchema>;

export const PredictionExpectationSchema = z.enum(["very_high", "high", "medium", "low", "very_low"]).describe("次ターンにこの候補が現れる期待度。確率値や校正済みスコアではなく離散値");
const PredictionCandidateBase = {
  content: NaturalLanguage.describe("次ターンのユーザー発話として予測する自然言語の内容"),
  expectation: PredictionExpectationSchema,
  contextSummary: NaturalLanguage.describe("予測の前提にした話題、状況、関係の短い自然言語要約。タグにしない"),
  rationale: NaturalLanguage.describe("この予測を置いた根拠。観測、直近の会話、Memoryのどれに基づくかを書く")
};
export const G1PredictionCandidateSchema = z.object({ ...PredictionCandidateBase, feature: NaturalLanguage.describe("語彙、文法、表記、口調、言い回しのどの軸の予測か") }).strict().describe("G1の表層的な次発話予測候補");
export const G2PredictionCandidateSchema = z.object({ ...PredictionCandidateBase, speechAct: NaturalLanguage.describe("質問、同意、拒否、保留、話題転換などの会話行為") }).strict().describe("G2の意味・命題・会話行為の次発話予測候補");
export const PredictionEvaluationSchema = z.object({
  group: z.enum(["g1", "g2"]).describe("評価対象の予測グループ"),
  match: z.enum(["primary", "alternative", "unexpected", "undecidable"]).describe("観測が予測候補に一致したか。候補外はunexpected、判断不能はundecidable"),
  surprise: z.enum(["none", "low", "medium", "high", "unknown"]).describe("予測と観測のずれの大きさ。離散値"),
  interpretation: NaturalLanguage.describe("予測と今回の発話のずれを、Agentがどう受け取ったか。観測事実と混ぜない")
}).strict().describe("候補ごとの予測誤差評価。MeaningやFeelingは含めない");
export type PredictionEvaluation = z.infer<typeof PredictionEvaluationSchema>;
export const PredictionOutputSchema = z.object({
  predictions: z.object({
    g1: z.object({ candidates: z.array(G1PredictionCandidateSchema).max(1).describe("G1の予測候補。最大1件") }).strict(),
    g2: z.object({ candidates: z.array(G2PredictionCandidateSchema).max(1).describe("G2の予測候補。最大1件") }).strict()
  }).strict().describe("G1/G2の予測。必ずg1とg2を持つobjectで、配列を直接置かない"),
  predictionEvaluations: z.array(PredictionEvaluationSchema).max(2).describe("前回予測の層ごとの最小評価。前回予測がなければ空配列"),
  investigation: z.object({
    reason: NaturalLanguage.describe("G3で追加調査する具体的な不確かさ又は矛盾"),
    uncertainty: z.enum(["none", "low", "medium", "high"]).describe("今回の解釈・予測の不確実性").optional(),
    importance: z.enum(["low", "medium", "high"]).describe("会話上の重要度").optional(),
    goalRelevance: z.enum(["none", "related", "direct"]).describe("今回のConcernとEventの目的との関連").optional(),
    target: z.enum(["next-user-turn", "previous-response", "interpretation"]).describe("追加調査の対象").optional()
  }).strict().optional().describe("必要な場合だけG3を起動する調査理由と判断根拠")
}).strict().describe("G1/G2の1回の構造化出力。predictions.g1.candidatesとpredictions.g2.candidatesを必ず持つ");
export type PredictionOutput = z.infer<typeof PredictionOutputSchema>;

export const PredictionContextSchema = z.object({
  agentId: Id,
  previousPrediction: z.object({ id: Id, createdAt: Instant, output: PredictionOutputSchema }).optional(),
  previousAction: FinalActionSchema.optional().describe("前回Predictionを作ったsource Runで確定したAction。今回の発話が前回応答にどう反応したかを読む補助信号であり、現在のActionを拘束しない"),
  g3Summary: NaturalLanguage.optional().describe("G3のfindingとhypothesisを区別して並べた短い要約。findingは取得済み根拠に基づく情報、hypothesisは未確定の解釈であり、どちらも発話・Feeling・保存を強制しない"),
  reconsideration: z.object({
    target: z.enum(["previous-response", "interpretation", "next-user-turn"]),
    previousAction: FinalActionSchema.optional(),
    reason: NaturalLanguage.optional(),
    sourceOccurredAt: Instant.optional(),
    stale: z.boolean().optional()
  }).strict().optional(),
  g3: z.object({
    findings: z.array(NaturalLanguage).max(5),
    hypotheses: z.array(NaturalLanguage).max(5),
    evaluations: z.array(z.object({
      hypothesis: NaturalLanguage,
      verdict: z.enum(["supported", "refuted", "unknown"]),
      evidence: NaturalLanguage,
      uncertainty: z.enum(["low", "medium", "high"])
    }).strict()).max(5).default([])
  }).strict().optional(),
  memoryCandidates: z.array(RetrievedItemSchema).max(5).default([])
}).strict();
export type PredictionContext = z.infer<typeof PredictionContextSchema>;

export const G3EvaluationSchema = z.object({
  hypothesis: NaturalLanguage.describe("評価対象の仮説"),
  verdict: z.enum(["supported", "refuted", "unknown"]).describe("取得根拠による仮説の支持・反証・判断不能"),
  evidence: NaturalLanguage.describe("verdictの根拠。取得したTool結果又はMemoryに基づく"),
  uncertainty: z.enum(["low", "medium", "high"]).describe("評価の不確実性")
}).strict();
export type G3Evaluation = z.infer<typeof G3EvaluationSchema>;
export const G3OutputSchema = z.object({
  findings: z.array(NaturalLanguage).max(5).describe("取得済みTool又はMemory根拠に基づく確認済みの情報。根拠が足りなければ空配列にする"),
  hypotheses: z.array(NaturalLanguage).max(5).describe("findingから導く未確定の解釈又は次に確かめたい仮説。事実として書かない"),
  evaluations: z.array(G3EvaluationSchema).max(5).default([]).describe("各hypothesisの支持・反証・判断不能。hypothesisがなければ空配列")
}).strict().describe("G3の構造化出力。Memory候補、永続ID、更新操作は含めない");
export type G3EvaluationOutput = z.infer<typeof G3OutputSchema>;

export const MemoryUpdatePayloadSchema = z.looseObject({
  sourceEventId: Id.optional(),
  sourceRunId: Id.optional(),
  sourceKind: z.enum(["agent-run", "experience-integration", "memory-update", "reflection-formation", "reflection-reconciliation"]).optional(),
  sourceId: Id.optional(),
  intents: z.array(MemoryIntentSchema).min(1).max(10),
  subjectsByIntent: z.array(z.array(Id)).optional(),
  formation: z.literal(true).optional()
});
export type MemoryUpdatePayload = z.infer<typeof MemoryUpdatePayloadSchema>;

export const DesireExpressionToneSchema = z.enum(["angry", "sad", "bored", "anxious", "joyful", "calm", "neutral"]);
export const DesireExpressionIntensitySchema = z.enum(["low", "medium", "high"]);
export const DesireExpressionSchema = z.object({
  tone: DesireExpressionToneSchema,
  intensity: DesireExpressionIntensitySchema,
  guidance: z.string().trim().min(1).max(1_000)
}).strict();
export type DesireExpression = z.infer<typeof DesireExpressionSchema>;
export const AgentCoreInputSchema = z.object({
  run: z.object({
    runId: Id,
    eventId: Id,
    agentId: Id,
    occurredAt: Instant,
    transport: z.object({ expiresAt: Instant, replyTo: Id.optional() }).optional()
  }),
  observation: ObservationSchema,
  desire: AgentDesireSchema.optional(),
  desirePolicy: z.string().trim().min(1).max(1_000).optional(),
  expressionPolicy: DesireExpressionSchema.optional(),
  selfChange: z.object({ content: z.string().trim().min(1).max(1_200) }).strict().optional(),
  substrate: SubstrateViewSchema.optional(),
  histories: z.array(HistoryMessageSchema).max(8).optional(),
  persona: BotPersonaSchema.optional(),
  currentSelf: CurrentSelfSchema,
  state: CurrentAgentStateSchema,
  otherPersonModels: z.array(PersonModelViewSchema).default([]),
  memories: z.array(MemorySchema),
  memoryRetrievalTrace: z.array(MemoryRetrievalTraceSchema).default([]),
  predictionContext: PredictionContextSchema.optional(),
  conversation: z.object({
    status: z.enum(["candidate", "active"]).describe("candidateは今回応答して開始し、activeは既存Conversationの継続"),
    counterpart: z.string().trim().min(1).max(120).optional().describe("自律的なpeer開始又はidle再開で使う自然言語の相手表示。IDや配送先ではない")
  }).strict().optional().describe("現在のConversation文脈。Goalやmodeは持たない"),
  personBasicKnowledge: PersonBasicKnowledgeViewSchema.optional(),
  personKnowingProfile: PersonKnowingProfileSchema.optional(),
  attentionCandidates: z.array(AttentionCandidateSchema).max(3).optional(),
  availableTools: z.array(z.object({ name: Id, description: NaturalLanguage, inputSchema: z.record(z.string(), z.unknown()) })),
  runtimeConstraints: z.array(NaturalLanguage),
  limits: RunLimitsSchema
}).strict().superRefine((value, context) => {
  const owners = [value.currentSelf.agentId, value.state.agentId, ...value.memories.map((item) => item.agentId)];
  if (owners.some((owner) => owner !== value.run.agentId)) context.addIssue({ code: "custom", message: "context contains data owned by another agent" });
  if (value.predictionContext !== undefined && value.predictionContext.agentId !== value.run.agentId) context.addIssue({ code: "custom", message: "prediction context belongs to another agent" });
  if (value.otherPersonModels.some(({ observerAgentId }) => observerAgentId !== value.run.agentId)) context.addIssue({ code: "custom", message: "other person model belongs to another observer" });
  if (value.otherPersonModels.some(({ subjectId }) => subjectId === value.run.agentId)) context.addIssue({ code: "custom", message: "self person model cannot be an other person model" });
});
export type AgentCoreInput = z.infer<typeof AgentCoreInputSchema>;

export const AgentCoreOutputSchema = z.object({ action: FinalActionSchema }).strict().describe("Agent Coreが決めた最終Action。DesireはDesire Selectorが決め、MemoryとRelationshipの更新はExperience Integrationが判断する");
export type AgentCoreOutput = z.infer<typeof AgentCoreOutputSchema>;


export const ToolExecutionRecordSchema = z.object({
  callId: Id,
  runId: Id,
  eventId: Id,
  name: Id,
  input: z.record(z.string(), z.unknown()),
  ok: z.boolean(),
  result: z.unknown().optional(),
  error: NaturalLanguage.optional(),
  startedAt: Instant,
  finishedAt: Instant
}).superRefine((value, context) => {
  if (value.ok && value.error !== undefined) context.addIssue({ code: "custom", path: ["error"], message: "successful Tool execution cannot contain an error" });
  if (!value.ok && value.error === undefined) context.addIssue({ code: "custom", path: ["error"], message: "failed Tool execution requires an error" });
});
export type ToolExecutionRecord = z.infer<typeof ToolExecutionRecordSchema>;

export const AgentRunOutputSchema = z.object({ desire: AgentDesireSchema.optional(), action: FinalActionSchema }).strict();
export const AgentRunResultSchema = z.object({
  assessment: EventAssessmentSchema.optional(),
  output: AgentRunOutputSchema,
  toolExecutions: z.array(ToolExecutionRecordSchema),
  budget: z.object({
    limits: RunLimitsSchema.pick({ deadlineMs: true, maxSteps: true, maxToolCalls: true }),
    consumed: z.object({ modelCalls: z.number().int().nonnegative(), toolCalls: z.number().int().nonnegative(), repairs: z.number().int().nonnegative() })
  }).optional()
});
export type AgentRunResult = z.infer<typeof AgentRunResultSchema>;


export const MessageEnvelopeSchema = z.object({
  id: Id,
  destination: Id,
  source: Id,
  sentAt: Instant,
  availableAt: Instant,
  expiresAt: Instant,
  attempt: z.number().int().min(0).max(32),
  correlationId: Id.optional(),
  causationId: Id.optional(),
  replyTo: z.string().min(1).optional(),
  payload: z.record(z.string(), z.unknown())
}).refine((value) => Date.parse(value.expiresAt) > Date.parse(value.sentAt), { message: "expiresAt must be after sentAt", path: ["expiresAt"] });
export type MessageEnvelope = z.infer<typeof MessageEnvelopeSchema>;

export type DomainErrorCode = "VALIDATION" | "CONFLICT" | "NOT_FOUND" | "TIMEOUT" | "ABORTED" | "EXTERNAL" | "LIMIT_EXCEEDED";
export class DomainError extends Error {
  constructor(readonly code: DomainErrorCode, message: string, options?: ErrorOptions) {
    super(message, options);
    this.name = "DomainError";
  }
}
