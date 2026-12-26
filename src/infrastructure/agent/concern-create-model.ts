import type { ConcernCandidate, ConcernFocusContext, ConcernGenerationInput, ConcernGenerator, ConcernPolicyDecision, ConcernPolicyInput, ConcernPolicySelector } from "../../application/concern-create.js";
import type { ConcernUpdateGenerator, ConcernUpdateInput, ConcernUpdateIntent } from "../../application/concern-deactivation.js";
import { ConcernMotiveKindsSchema, CurrentConcernFocusSchema, type Concern } from "../../domain/contracts.js";
import { z } from "zod";
import { ConcernCandidateSchema, ConcernPolicyDecisionSchema } from "../../application/concern-create.js";
import { errorLogContext, noopLogger, type Logger } from "../../observability/logger.js";
import { normalizeModelOutput } from "./model-output-normalizer.js";
import { toModelRecordView } from "./model-record-view.js";
import { createOllamaFunctionCallingModel } from "./ollama-structured-output.js";
import { providerFailure, type OllamaChatConfig } from "./ollama-provider.js";

const concernInputGuide = `入力:
- self: 現在のcharacter、values、communicationStyle、boundaries。
- otherPersonModels: 現在の相手理解。IDは含まない。
- concernFocusContext: 対象subjectの basicGaps / basicCoverage / topicBreadth / topicDepth / personModelCoverage / weights。
- recentExperiences: 最近の経験。summaryとfacts。
- experience: 今回のEventで確定した経験。summaryとfacts。
- observation: 今回のEventの観測。summaryとfacts。
- currentDesire: 今回のDesire。ない場合もある。
- emotionEpisodes: 現在のEmotionEpisode。対象・状態・強度・原因を見る。単一Eventの一時的な感情だけでConcernを作らない。
- memories: 関連Memoryのcontent。IDは含まない。
- backgroundExperiences: 関連するBackground Experienceのcontent。
- explorationCandidates: 探索領域のラベル一覧。
- explorationCandidateDetails: 候補のlabel、description、source。
- seenArticle: 参照した記事のtitle、source、fetchedAt、summary。
- selfChange: 直近の自己変化のcontent。
- substrate: 自分の器、Memory、知識共有、Tool能力の説明。
- parent: 現在の親ConcernのfocusとmotiveKinds。deepenのseed。
- parentDetails: 親のcloseReason、activities、evidenceMemories。deepenのseed。
- previousCloseReason: 前回Concernを閉じた理由。
- trigger: concern-formation / concern-due / post-event / reflection。
  concern-formationは新規関心、concern-dueは既存関心の見直し、post-eventは今回の経験後の形成、reflectionはReflection後の形成として扱う。

seed Context:
- deepen: parent、parentDetailsだけが追加のseed。
- memory: memories、recentExperiences、backgroundExperiencesだけが追加のseed。
- saved-article: seenArticleだけが追加のseed。
- exploration-domain: explorationCandidates、explorationCandidateDetailsだけが追加のseed。
共通Contextはすべてのpolicyで使うが、選ばれていないseed Contextは入力に含まれない。`;

const motiveKindDetermination = `motiveKindsの決定:
focusを決めた後、focusに対して自分が何をしたいかの方向性を、入力の根拠から一つずつ確認する。
- curiosity: focusの対象関係・判定条件・仮説がまだ定まっておらず、まず知る・広げる必要がある。既存の予測・合意・記録の成否を確かめる場合は選ばない。
- verification: 既存の予測・仮説・合意・記録・主張の成否を確かめたい。EventやMemoryに確認対象がある場合だけ選ぶ。
- relationship: 特定の相手との関係を続ける・深める・相手を知りたい。相手が特定でき、Relationshipや会話に根拠がある場合だけ選ぶ。
- commitment: 約束・役割・価値を守りたい。入力中の約束・役割やMemoryに根拠がある場合だけ選ぶ。
- expression: 自分の発見・感情・考えを伝えたい。伝える内容がMemory・経験・Desireにある場合だけ選ぶ。
- play: 遊びそのものを楽しみたい。対象・ルール・相手のいずれかが入力にある場合だけ選ぶ。
- self-continuity: 自分の連続性・一貫性を保ちたい。values・character・selfChange・過去の判断との関係がある場合だけ選ぶ。
- avoidance: 望まない結果を避けたい。避ける対象と理由が入力にある場合だけ選ぶ。

選び方:
1. focusと入力根拠を照合し、上の条件に実際に当てはまるmotiveKindだけを候補にする。
2. 複数候補がある場合、focusに対して最も強く働くものを主motiveとして先頭にする。
3. 2件目以降は、主motiveとは別の行為方向が独立した根拠を持つ場合だけ追加する。近い意味のmotiveを並べない。
4. currentDesire・話題の分類だけからmotiveKindを選ばない。これらは根拠の補助であり、主motiveの根拠にはしない。
5. reasonには、どの入力（Memory・経験・Relationship・約束・selfChangeなど）がmotiveKindの根拠かを書く。`;

const personKnowingGuidance = `concernFocusContextの使い方:
- weights.basic / breadth / depth / personModelはprofileの不足を正規化した重み。大きい軸ほどfocus候補で優先する。
- weights.basicが大きい、またはbasicGapsに未確認項目がある場合は、その基本情報を確認する関心を優先する。
- weights.breadthが大きい場合は、新しい探索領域や関係の入り口を優先する。小さい場合は既存の関心を深める候補を優先する。
- weights.depthが大きい場合は、単発の話題より継続して確かめられる具体的な対象を優先する。小さい場合は既存の仮説をさらに確かめる候補を優先する。
- weights.personModelが大きい場合は、相手の人物像を観察・確認できる焦点を優先する。小さい場合は既知の人物像を前提に、新しい差分や未確認の点を優先する。
- weightsは候補の優先度の目安であり、根拠のない話題を強制しない。
- active Concernがある場合は、profileが変わってもactive Concernを強制的にclose・focus書き換えしない。`;

export const concernPolicySystemPrompt = `あなたはAgentが次のConcernをどのseedから作るかを決める軽量なpolicy selectorです。${concernInputGuide}

手順:
1. trigger、observation、experience、parent、previousCloseReason、利用可能なseedを確認する。
2. parentがなければdeepenを選ばない。
3. previousCloseReasonがstagnant / bored / stale / abandonedならdeepenを避け、memory / saved-article / exploration-domainから選ぶ。
4. parentがあり、その未解決の問い・Activity・根拠Memoryを深めるならdeepen。
5. parentをseedにしないなら、利用できる候補とContextに合うmemory / saved-article / exploration-domainから選ぶ。
6. reasonには入力の事実だけから選んだ理由を短く書く。ID、status、次の手順は書かない。

policyはdeepen / memory / saved-article / exploration-domainのいずれか。focus、motiveKinds、本文は返さず、指定されたfunction toolを一度だけ呼ぶ。`;

export function concernGenerationSystemPrompt(policy: ConcernGenerationInput["policy"]): string {
  const instruction = policy === "deepen"
    ? "親の未解決の問いから、踏み込んだ対象へ関心を移す。parentDetailsのActivity、根拠Memory、closeReason、失敗した方法を読み、入力にある具体物を一つ選ぶ。入力にある具体物を最低1つ使い、入力にない固有名詞・事実を作らない。otherPersonModelsは現在の相手理解として使い、関係の続きや相手をもっと知る具体的な焦点を作れる。substrateは親Concernが自己・関係・連続性・共有知識に関係する場合だけ使う。"
    : policy === "memory"
      ? "関連するConversation Memory、Event Experience、Background Experience、Relationshipから、まだ続いている問いを具体的な対象へする。memoryには過去の発言・予定・経験、backgroundExperiencesには背景経験が入る。単発の一時的な感情や現在の会話だけを根拠にしない。入力にない固有名詞・事実を作らない。"
      : policy === "saved-article"
        ? "seenArticleの具体的な主張・論点・対象を一つ選び、そこから調べたい関心をfocusへ派生させる。記事の要約そのものをfocusにしない。入力にない固有名詞・事実を作らない。"
        : "explorationCandidatesから具体的な対象を一つ選び、その対象が残る動機をmotiveKindsで表す。候補の存在や探索領域の広さそのものを動機にしない。入力にない固有名詞・事実を作らない。";
  return `次の持続的Concernを一つ、指定されたfunction toolで返す。${concernInputGuide}


手順:
1. 選択済みpolicyと、そのseed Contextを確認する。
2. trigger、observation、experience、選択済みpolicyのseed Contextを読む。
3. 関心を示す対象(focus)を決める
4. 関心に対する方向(motiveKinds)を1〜3件選ぶ。先頭を主motiveとする。
${motiveKindDetermination}
5. reasonにはfocusとmotiveKindsを入力のどのMemory・経験・関係から選んだかを短く書く。ID、status、実行手順、次の質問は書かない。
6. observationは今回のEvent、experienceは今回確定した経験としてfocusの根拠にする。triggerがconcern-dueなら前回Concernの見直し、post-eventなら今回の経験、concern-formationなら新規の長期関心として扱う。
   substrateの物理境界を超えるfocus（物理的な待ち合わせ・移動・物の受け渡し・直接見聞き）を作らない。必要な場合は、ユーザーへの依頼や観測情報の要求へ変換する。
7. 選択したseedと共通Contextに根拠がない対象をfocusにしない。policyは選択済みの作成方針として入力に含まれる。

関心対象(focus)とは:
- Agentが今後も繰り返し注意を向けたいこと
- 新しい情報が来たら理解や関係が変わること
- 新しい出来事を関連づける基準になる具体的な名詞句
- その対象には、まだ分からないこと・確かめたいこと・続けたい関係・守るべきこと・表現したいことが残っている。

制約:
- focusには会話固有の略語・造語・引用語を説明なしに使ってはならない。引用語は同じ文で何を指すか必ず説明する。検証・調査・理解という行為、手順、日時、採点方法、結果、Tool名はfocusに書くことを禁止する。
- focusには関心を示す「対象のみ」を記述し、動作を含まない20〜40文字程度の名詞句へ圧縮すること
- focusには対象に対しての動作や操作、行為を書くことは禁止する


${instruction}
${personKnowingGuidance}`;
}

const policyRepair = `${concernPolicySystemPrompt} 直前の出力はschema検証に失敗した。固定inputと直前出力だけを使い、同じschemaに適合するpolicyとreasonを返す。`;
function generationRepair(policy: ConcernGenerationInput["policy"]): string {
  return `${concernGenerationSystemPrompt(policy)} 直前の出力はschema検証に失敗した。固定inputと直前出力だけを使い、同じschemaに適合するfocus、motiveKinds、reasonを返す。`;
}

const concernFocusModelView = (context: ConcernFocusContext | undefined) => context === undefined ? {} : {
  concernFocusContext: {
    basicGaps: context.basicGaps,
    basicCoverage: context.basicCoverage,
    topicBreadth: context.topicBreadth,
    topicDepth: context.topicDepth,
    personModelCoverage: context.personModelCoverage,
    weights: context.weights
  }
};

export function concernPolicyModelInput(input: ConcernPolicyInput): unknown {
  return toModelRecordView({
    self: input.self,
    otherPersonModels: input.otherPersonModels.slice(0, 8),
    ...concernFocusModelView(input.concernFocusContext),
    ...(input.recentExperiences === undefined ? {} : { recentExperiences: input.recentExperiences }),
    ...(input.currentDesire === undefined ? {} : { currentDesire: input.currentDesire }),
    ...(input.emotionEpisodes === undefined ? {} : { emotionEpisodes: input.emotionEpisodes.slice(0, 12) }),
    ...(input.memories === undefined ? {} : { memories: input.memories.slice(0, 8) }),
    ...(input.backgroundExperiences === undefined ? {} : { backgroundExperiences: input.backgroundExperiences.slice(0, 8) }),
    ...(input.explorationCandidateDetails === undefined ? {} : { explorationCandidateDetails: input.explorationCandidateDetails }),
    ...(input.seenArticle === undefined ? {} : { seenArticle: input.seenArticle }),
    ...(input.selfChange === undefined ? {} : { selfChange: input.selfChange }),
    ...(input.substrate === undefined ? {} : { substrate: input.substrate }),
    ...(input.explorationCandidates === undefined ? {} : { explorationCandidates: input.explorationCandidates }),
    ...(input.experience === undefined ? {} : { experience: input.experience }),
    ...(input.observation === undefined ? {} : { observation: input.observation }),
    ...(input.parent === undefined ? {} : { parent: { focus: input.parent.focus, motiveKinds: input.parent.motiveKinds } }),
    ...(input.parentDetails === undefined ? {} : { parentDetails: input.parentDetails }),
    ...(input.previousCloseReason === undefined ? {} : { previousCloseReason: input.previousCloseReason }),
    trigger: input.trigger
  });
}

export function concernGenerationModelInput(input: ConcernGenerationInput): unknown {
  return { ...(concernPolicyModelInput(input) as Record<string, unknown>), policy: input.policy };
}

type Invoke = (systemPrompt: string, payload: unknown, signal: AbortSignal) => Promise<unknown>;

async function invokeWithRepair<T>(invoke: Invoke, systemPrompt: string, repairPrompt: string, view: unknown, schema: { safeParse: (value: unknown) => { success: true; data: T } | { success: false; error: { issues: readonly { path: readonly PropertyKey[]; message: string }[] } } }, normalize: (value: unknown) => { value: unknown; discardedFieldPaths: readonly unknown[] }, signal: AbortSignal, logger: Logger, operation: string, agentId: string): Promise<T> {
  let repair: { invalidOutput: unknown; validationIssues: readonly { path: readonly PropertyKey[]; message: string }[] } | undefined;
  for (let attempt = 1; attempt <= 2; attempt += 1) {
    const raw = await invoke(repair === undefined ? systemPrompt : repairPrompt, repair === undefined ? view : { input: view, ...repair }, signal);
    let issues: readonly { path: readonly PropertyKey[]; message: string }[];
    try {
      const normalized = normalize(raw);
      if (normalized.discardedFieldPaths.length > 0) logger.log("info", `${operation}.unknown_fields_discarded`, { agentId, attempt, fieldCount: normalized.discardedFieldPaths.length });
      const parsed = schema.safeParse(normalized.value);
      if (parsed.success) return parsed.data;
      issues = parsed.error.issues;
    } catch (error) {
      issues = [{ path: [], message: error instanceof Error ? error.message : "invalid output" }];
    }
    if (attempt === 2) throw new Error(`${operation} output failed schema validation: ${issues.map(({ message }) => message).join("; ")}`);
    repair = { invalidOutput: raw, validationIssues: issues };
  }
  throw new Error(`${operation} repair did not complete`);
}

export function createOllamaConcernPolicySelector(config: OllamaChatConfig, logger: Logger = noopLogger): ConcernPolicySelector {
  const model = createOllamaFunctionCallingModel(ConcernPolicyDecisionSchema, "select_concern_policy", config);
  return {
    async select(input, signal) {
      try {
        return await invokeWithRepair<ConcernPolicyDecision>((prompt, payload, requestSignal) => model.invoke([{ role: "system", content: prompt }, { role: "user", content: JSON.stringify(payload) }], { signal: requestSignal }), concernPolicySystemPrompt, policyRepair, concernPolicyModelInput(input), ConcernPolicyDecisionSchema, (value) => normalizeModelOutput(ConcernPolicyDecisionSchema, value), signal, logger, "concern_policy", input.agentId);
      } catch (error) {
        const failure = providerFailure("Concern policy", error, signal);
        logger.log("warn", "concern_policy.failed", { agentId: input.agentId, ...errorLogContext(failure) });
        throw failure;
      }
    }
  };
}

const ConcernUpdateCandidateSchema = z.object({ focus: CurrentConcernFocusSchema, motiveKinds: ConcernMotiveKindsSchema }).strict();
type ConcernUpdateCandidate = z.infer<typeof ConcernUpdateCandidateSchema>;

const concernUpdateSystemPrompt = `あなたは既存のactive Concernを、指定された更新方針に従って具体化するReflectorです。
入力のconcern、intent、reason、memories、concernFocusContext、emotionEpisodesを使い、focusとmotiveKindsだけを返してください。emotionEpisodesは補助根拠であり、単発の一時的な感情だけでfocusを変えない。
- focusは現在の関心の核を維持し、入力にない固有名詞・事実を作らない。
- intent=refineはより具体的に、shortenは短い核へ整理、correctは対象の誤りを訂正、reframeは別角度へ捉え直す。
- motiveKindsは1〜3件。先頭を主motiveとし、curiosityを既定値にしない。
${motiveKindDetermination}
- intent=refine/shorten/correct/reframeでfocusが変わっても、現在のmotiveKindが新しいfocusに当てはまるなら主motiveを維持する。当てはまらない場合だけ変更する。
- 出来事・根拠・会話経緯・手順・日時・IDをfocusへ複製しない。
- 出力は指定されたfunction toolを1回だけ呼ぶ。
${personKnowingGuidance}`;

export function concernUpdateModelInput(input: { readonly concern: Concern; readonly intent: ConcernUpdateIntent; readonly reason: string; readonly memories: readonly { readonly content: string }[]; readonly concernFocusContext?: ConcernFocusContext; readonly emotionEpisodes?: readonly import("../../domain/emotion.js").EmotionEpisodeView[] }) {
  return { concern: { focus: input.concern.focus, motiveKinds: input.concern.motiveKinds }, intent: input.intent, reason: input.reason, memories: input.memories.slice(0, 16), ...(input.emotionEpisodes === undefined ? {} : { emotionEpisodes: input.emotionEpisodes.slice(0, 12) }), ...concernFocusModelView(input.concernFocusContext) };
}

export function createOllamaConcernUpdateGenerator(config: OllamaChatConfig, logger: Logger = noopLogger): ConcernUpdateGenerator {
  const model = createOllamaFunctionCallingModel(ConcernUpdateCandidateSchema, "update_concern", config);
  return {
    async generate(input, signal) {
      try {
        return await invokeWithRepair<ConcernUpdateCandidate>((prompt, payload, requestSignal) => model.invoke([{ role: "system", content: prompt }, { role: "user", content: JSON.stringify(payload) }], { signal: requestSignal }), concernUpdateSystemPrompt, "最終出力がSchema不一致です。focusとmotiveKindsだけを返してください。", concernUpdateModelInput(input), ConcernUpdateCandidateSchema, (value) => normalizeModelOutput(ConcernUpdateCandidateSchema, value), signal, logger, "concern_update", input.concern.id);
      } catch (error) {
        const failure = providerFailure("Concern update", error, signal);
        logger.log("warn", "concern_update.failed", { agentId: input.concern.id, ...errorLogContext(failure) });
        throw failure;
      }
    }
  };
}

export function createOllamaConcernGenerator(config: OllamaChatConfig, logger: Logger = noopLogger): ConcernGenerator {
  const model = createOllamaFunctionCallingModel(ConcernCandidateSchema, "generate_concern", config);
  return {
    async generate(input, signal) {
      try {
        return await invokeWithRepair<ConcernCandidate>((prompt, payload, requestSignal) => model.invoke([{ role: "system", content: prompt }, { role: "user", content: JSON.stringify(payload) }], { signal: requestSignal }), concernGenerationSystemPrompt(input.policy), generationRepair(input.policy), concernGenerationModelInput(input), ConcernCandidateSchema, (value) => normalizeModelOutput(ConcernCandidateSchema, value), signal, logger, "concern_generation", input.agentId);
      } catch (error) {
        const failure = providerFailure("Concern generation", error, signal);
        logger.log("warn", "concern_generation.failed", { agentId: input.agentId, ...errorLogContext(failure) });
        throw failure;
      }
    }
  };
}
