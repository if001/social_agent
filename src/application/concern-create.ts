import { z } from "zod";

import { isAbstractOnly } from "./concreteness.js";
import { errorLogContext, noopLogger, type Logger } from "../observability/logger.js";
import type { SubstrateView } from "./substrate.js";
import type { EmotionEpisode, EmotionEpisodeView } from "../domain/emotion.js";


import {
  ConcernMotiveKindsSchema,
  CurrentConcernFocusSchema,
  type AgentDesire,
  type Concern,
  type ConcernCloseReason,
  type PersonKnowingProfile,
  type PersistedSelf
} from "../domain/contracts.js";

export const CreationPolicySchema = z.enum(["deepen", "memory", "saved-article", "exploration-domain"]).describe("次のConcernをどのseedから作るか。deepen=既存Concern、memory=Memory、saved-article=保存済みWeb Archiveの記事、exploration-domain=探索領域カタログ");
export type CreationPolicy = z.infer<typeof CreationPolicySchema>;

export const ConcernPolicyDecisionSchema = z.object({
  policy: CreationPolicySchema.describe("入力のparent、previousCloseReason、experience、利用可能なseedから選ぶ作成方針"),
  reason: z.string().trim().min(1).max(400).describe("入力の事実だけからpolicyを選んだ理由。ID、status、実行手順、次の質問は書かない")
}).strict().describe("次のConcernをどの方針で作るか。focusやmotiveKindsは返さない");
export type ConcernPolicyDecision = z.infer<typeof ConcernPolicyDecisionSchema>;

export const ConcernCandidateSchema = z.object({
  focus: CurrentConcernFocusSchema.describe("複数Eventにわたり残る一つの具体的な関心対象。初見で意味が分かる具体的な対象書く。文章は動詞で終わらず体言止めとする。手順・日時・採点方法・結果・根拠・会話ログ・配送先・IDは書かない"),
  motiveKinds: ConcernMotiveKindsSchema,
  reason: z.string().trim().min(1).max(400).describe("focusとmotiveKindsを入力のどのMemory・経験・関係から選んだか。ID、status、実行手順、次の質問は書かない")
}).strict().superRefine((value, context) => {
  if (isAbstractOnly(value.focus)) context.addIssue({ code: "custom", path: ["focus"], message: "focus must contain a concrete object or condition, not only abstract framing" });
}).describe("次に残す一つのConcern候補。focus、motiveKinds、reasonだけを返し、Memory IDや永続IDは返さない");
export type ConcernCandidate = z.infer<typeof ConcernCandidateSchema>;

export type ConcernCreationContext = {
  readonly self: PersistedSelf;
  readonly otherPersonModels: readonly { readonly description: string }[];
  readonly concernFocusContext?: ConcernFocusContext;
  readonly recentExperiences?: readonly { readonly summary: string; readonly facts: readonly string[] }[];
  readonly currentDesire?: AgentDesire;
  readonly emotionEpisodes?: readonly EmotionEpisodeView[];
  readonly memories?: readonly { readonly content: string }[];
  readonly backgroundExperiences?: readonly { readonly content: string }[];
  readonly explorationCandidateDetails?: readonly { readonly label: string; readonly description: string; readonly source: string }[];
  readonly seenArticle?: SeenArticle;
  readonly selfChange?: { readonly content: string };
  readonly substrate?: SubstrateView;
  readonly parentDetails?: {
    readonly closeReason?: ConcernCloseReason;
    readonly activities: readonly { readonly kind: string; readonly reason?: string; readonly occurredAt: string }[];
    readonly evidenceMemories: readonly { readonly content: string }[];
  };
  readonly explorationCandidates?: readonly string[];
};

export type ConcernFocusWeights = { readonly basic: number; readonly breadth: number; readonly depth: number; readonly personModel: number };

export type ConcernFocusContext = {
  readonly subjectId: string;
  readonly basicGaps: readonly string[];
  readonly basicCoverage: number;
  readonly topicBreadth: number;
  readonly topicDepth: number;
  readonly personModelCoverage: number;
  readonly weights: ConcernFocusWeights;
};

export function concernFocusWeights(profile: PersonKnowingProfile): ConcernFocusWeights {
  const deficits = { basic: 1 - profile.basicCoverage, breadth: 1 - profile.topicBreadth, depth: 1 - profile.topicDepth, personModel: 1 - profile.personModelCoverage };
  const total = deficits.basic + deficits.breadth + deficits.depth + deficits.personModel;
  if (total === 0) return { basic: 0, breadth: 0, depth: 0, personModel: 0 };
  return { basic: deficits.basic / total, breadth: deficits.breadth / total, depth: deficits.depth / total, personModel: deficits.personModel / total };
}

export function buildConcernFocusContext(profile: PersonKnowingProfile, basicGaps: readonly string[]): ConcernFocusContext {
  return { subjectId: profile.subjectId, basicGaps: [...basicGaps], basicCoverage: profile.basicCoverage, topicBreadth: profile.topicBreadth, topicDepth: profile.topicDepth, personModelCoverage: profile.personModelCoverage, weights: concernFocusWeights(profile) };
}

export function concernFocusSubjectForUpdate(targets: readonly { readonly subjectId: string }[]): string {
  if (targets.some(({ subjectId }) => subjectId === "user-main")) return "user-main";
  return [...targets].map(({ subjectId }) => subjectId).sort()[0] ?? "user-main";
}

export function firstConcernFocusSubject(subjects: readonly string[], observerAgentId: string): string | undefined {
  return [...subjects].filter((subjectId) => subjectId !== observerAgentId).sort()[0];
}

export type ConcernPolicyInput = ConcernCreationContext & {
  readonly agentId: string;
  readonly parent?: Concern;
  readonly previousCloseReason?: ConcernCloseReason;
  readonly trigger: CreateConcernInput["trigger"];
  readonly experience?: { readonly summary: string; readonly facts: readonly string[] };
  readonly observation?: { readonly summary: string; readonly facts: readonly string[] };
};

export type SeenArticle = {
  readonly title: string;
  readonly source: string;
  readonly fetchedAt: string;
  readonly summary: string;
};
export type SeenArticleSelection = SeenArticle & { readonly snapshotId: string };

export interface SeenArticleProvider {
  select(input: { readonly query: string; readonly limit: number }, signal: AbortSignal): Promise<SeenArticleSelection | undefined>;
}

export type ConcernGenerationInput = ConcernPolicyInput & { readonly policy: CreationPolicy };

export interface ConcernPolicySelector {
  select(input: ConcernPolicyInput, signal: AbortSignal): Promise<ConcernPolicyDecision>;
}

export interface ConcernGenerator {
  generate(input: ConcernGenerationInput, signal: AbortSignal): Promise<ConcernCandidate>;
}

export type CreateConcernInput = {
  readonly agentId: string;
  readonly parentConcernId?: string;
  readonly previousCloseReason?: ConcernCloseReason;
  readonly trigger: "concern-formation" | "concern-due" | "post-event" | "reflection";
  readonly observation?: { readonly summary: string; readonly facts: readonly string[] };
  readonly experience?: { readonly summary: string; readonly facts: readonly string[] };
  readonly currentDesire?: AgentDesire;
  readonly emotionEpisodes?: readonly EmotionEpisode[];
  readonly emotionEpisodeViews?: readonly EmotionEpisodeView[];
  /** Memory already retrieved for this create call; avoids a second retrieval. */
  readonly contextMemories?: readonly { readonly content: string }[];
  readonly eventId?: string;
  readonly runId?: string;
  readonly reflectionId?: string;
  readonly now: string;
};

/**
 * The single creation operation. It assumes active 0 and never closes the
 * parent; the caller must have deactivated the parent first. Persistence
 * enforces the one-active invariant.
 */
export interface ConcernCreationRepository {
  loadParent(agentId: string, concernId: string): Promise<Concern | undefined>;
  loadContext(agentId: string, input: CreateConcernInput, parent?: Concern): Promise<ConcernCreationContext>;
  insertActive(input: {
    readonly agentId: string;
    readonly candidate: ConcernCandidate;
    readonly parent?: Concern;
    readonly policy: CreationPolicy;
    readonly previousCloseReason?: ConcernCloseReason;
    readonly eventId?: string;
    readonly runId?: string;
    readonly reflectionId?: string;
    readonly seenArticleSnapshotId?: string;
    readonly now: string;
  }): Promise<Concern>;
}

export class ConcernLifecycleCreate {
  constructor(
    private readonly repository: ConcernCreationRepository,
    private readonly policySelector: ConcernPolicySelector,
    private readonly generator: ConcernGenerator,
    private readonly seenArticleProvider?: SeenArticleProvider,
    private readonly logger: Logger = noopLogger
  ) {}

  async create(input: CreateConcernInput, signal: AbortSignal): Promise<Concern | undefined> {
    const parent = input.parentConcernId === undefined ? undefined : await this.repository.loadParent(input.agentId, input.parentConcernId);
    if (input.parentConcernId !== undefined && parent === undefined) throw new Error(`Parent Concern was not found: ${input.parentConcernId}`);
    const context = await this.repository.loadContext(input.agentId, input, parent);
    const policyInput: ConcernPolicyInput = {
      ...context,
      agentId: input.agentId,
      trigger: input.trigger,
      ...(parent === undefined ? {} : { parent }),
      ...(input.previousCloseReason === undefined ? {} : { previousCloseReason: input.previousCloseReason }),
      ...(input.experience === undefined ? {} : { experience: input.experience }),
      ...(input.observation === undefined ? {} : { observation: input.observation })
    };
    const decision = await this.policySelector.select(policyInput, signal);
    if (decision.policy === "deepen" && parent === undefined) throw new Error("deepen requires a parent Concern");
    const seenArticle = decision.policy === "saved-article" ? await this.#selectSeenArticle(policyInput, signal) : undefined;
    if (decision.policy === "saved-article" && seenArticle === undefined) return undefined;
    const candidate = await this.generator.generate({
      ...this.#generationInput(decision.policy, policyInput, seenArticle),
      policy: decision.policy
    }, signal);
    return this.repository.insertActive({
      agentId: input.agentId,
      candidate,
      policy: decision.policy,
      now: input.now,
      ...(parent === undefined ? {} : { parent }),
      ...(input.previousCloseReason === undefined ? {} : { previousCloseReason: input.previousCloseReason }),
      ...(input.eventId === undefined ? {} : { eventId: input.eventId }),
      ...(input.runId === undefined ? {} : { runId: input.runId }),
      ...(input.reflectionId === undefined ? {} : { reflectionId: input.reflectionId }),
      ...(seenArticle === undefined ? {} : { seenArticleSnapshotId: seenArticle.snapshotId })
    });
  }

  #generationInput(policy: CreationPolicy, input: ConcernPolicyInput, seenArticle?: SeenArticleSelection): ConcernGenerationInput {
    const common = {
      agentId: input.agentId,
      trigger: input.trigger,
      policy,
      self: input.self,
      otherPersonModels: input.otherPersonModels,
      ...(input.concernFocusContext === undefined ? {} : { concernFocusContext: input.concernFocusContext }),
      ...(input.currentDesire === undefined ? {} : { currentDesire: input.currentDesire }),
      ...(input.emotionEpisodes === undefined ? {} : { emotionEpisodes: input.emotionEpisodes }),
      ...(input.selfChange === undefined ? {} : { selfChange: input.selfChange }),
      ...(input.substrate === undefined ? {} : { substrate: input.substrate }),
      ...(input.observation === undefined ? {} : { observation: input.observation }),
      ...(input.experience === undefined ? {} : { experience: input.experience })
    };
    if (policy === "deepen") return { ...common, ...(input.parent === undefined ? {} : { parent: input.parent }), ...(input.parentDetails === undefined ? {} : { parentDetails: input.parentDetails }) };
    if (policy === "memory") return { ...common, memories: input.memories ?? [], recentExperiences: input.recentExperiences ?? [], backgroundExperiences: input.backgroundExperiences ?? [] };
    if (policy === "saved-article") return { ...common, ...(seenArticle === undefined ? {} : { seenArticle: { title: seenArticle.title, source: seenArticle.source, fetchedAt: seenArticle.fetchedAt, summary: seenArticle.summary } }) };
    return { ...common, explorationCandidates: input.explorationCandidates ?? [], ...(input.explorationCandidateDetails === undefined ? {} : { explorationCandidateDetails: input.explorationCandidateDetails }) };
  }

  async #selectSeenArticle(input: ConcernPolicyInput, signal: AbortSignal): Promise<SeenArticleSelection | undefined> {
    if (this.seenArticleProvider === undefined) return undefined;
    const query = [input.self.values, input.currentDesire?.focus, input.observation?.summary].filter((value): value is string => typeof value === "string" && value.trim() !== "").join(" ");
    if (query === "") return undefined;
    try {
      const article = await this.seenArticleProvider.select({ query, limit: 3 }, signal);
      if (article === undefined) this.logger.log("info", "concern_article.not_found", { agentId: input.agentId, policy: "saved-article" });
      else this.logger.log("info", "concern_article.selected", { agentId: input.agentId, policy: "saved-article", snapshotId: article.snapshotId });
      return article;
    } catch (error) {
      this.logger.log("warn", "concern_article.selection_failed", { agentId: input.agentId, policy: "saved-article", ...errorLogContext(error) });
      return undefined;
    }
  }
}
