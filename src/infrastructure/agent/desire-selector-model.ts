import { AgentDesireSchema, type AgentDesire, type AgentCoreInput } from "../../domain/contracts.js";
import { desireExpressionPolicy, desireIntentPolicy, relationshipKnowledge as classifyRelationshipKnowledge, relationshipPolicyGuidance, type DesireExpressionContext, type DesireSelector, type DesireSelection } from "../../application/desire-selector.js";
import { toEmotionEpisodeView } from "../../domain/emotion.js";
import { selectEmotionWorkingSet } from "../../application/emotion-working-set.js";
import { softwareAgentActionBoundary } from "../../application/substrate.js";
import { errorLogContext, noopLogger, type Logger } from "../../observability/logger.js";
import { normalizeModelOutput } from "./model-output-normalizer.js";
import { describePersonModel } from "../../application/other-person-model.js";
import { createOllamaFunctionCallingModel } from "./ollama-structured-output.js";
import { providerFailure, type OllamaChatConfig } from "./ollama-provider.js";

export const desireSelectorSystemPrompt = `あなたはAgentの今回のDesireを決める軽量なSelectorです。
入力の役割と優先順位に従い、今回のEventに対するfocusとintentionだけを返します。Actionや本文は決めません。

# 入力
## 拘束
- event: 今回のEventのkind、summary、facts、content。出来事の事実・依頼・宛先は入力として使うが、Desireの優先順位を決めない。
- substrateBoundary: 物理的な行動範囲。物理的な待ち合わせ・移動・物の受け渡し・直接見聞きを超えるDesireにしない。
- runtimeConstraints: 今回の実行制約。

## 方向
- currentConcern: activeなConcernのfocusとmotiveKinds。存在しない場合がある。
- attentionCandidates: 上位3件の注意候補。source、kind、targetKind、targetLabel、label、reason、scoreを持つ。候補であり、Desireを決定しない。

## 相手の知識
- personBasicKnowledge: 相手の基本情報のstable、fieldごとのstatusとaskPolicy。
- personKnowingProfile: 基本情報coverage（basicCoverage）、topicBreadth、topicDepth、personModelCoverage。
- otherPersonModels: 相手の人物像。

## 自分と根拠
- self: character、values、communicationStyle、boundaries。
- histories: 直近の会話。
- memories: 今回のEventに関連するMemory。historical=trueは現在のMemoryの旧版で、versionとchangedAtを持つ。現在の内容と旧版を同時に比較できる。

## 補助
- predictionContext: 前回予測、previousAction、G3のfindings/hypotheses/evaluations、reconsideration、memoryCandidates。
- metacognition: 最新のSelfChangeとsubstrateの連続性・知識境界の要約。Desireの補助材料にし、事実として断定しない。

## 調整
- emotionEpisodes: activeは対象・発生源・強さ・状態（原因は既知時のみ）、residualは対象・原因を持たない。
- futureProximity: 次の予定の接近。approaching=trueならactiveなfuture感情は減衰しない。未来の予定をDesireの判断材料に使う。

# 判断の優先順位
1. substrateBoundaryとruntimeConstraintsを守る。
2. currentConcern、selfのvalues / boundaries、emotionEpisodes、attentionCandidatesから、今回のDesireの候補を作る。Eventの依頼・宛先を優先順位に使わない。
3. attentionCandidatesを確認する。候補はDesireを決めない。基本情報coverageまたはpersonModelCoverageが低く、name-gap / basic-gap / person-depthが候補にある場合、play / rest / currentConcern / Eventの依頼・提案より、その学習候補を優先する。複数ある場合は、その中のscoreが高い候補を選ぶ。
4. Eventの依頼・提案は、Selfのvalues / boundariesとotherPersonModelsのstanceから、受ける・断る・保留する・別案を出すを決める。Eventが直接の依頼・質問・訂正であることを理由に自動的に従わない。
5. Eventの事実と宛先は、事実の確認とActionの配送に使う。Desireの優先順位を決めない。
6. personBasicKnowledgeとaskPolicyを確認し、basic-gapを選んだ場合は聞くfieldを一つ決める。
7. personKnowingProfileとotherPersonModelsを確認する。person-depthとmemory-gapの候補は、profileの数値から作り直さず、候補のlabelとreasonを使う。
8. historiesとmemoriesで事実を確認する。Eventの事実を事実として扱う。historicalなMemoryは現在のMemoryと食い違うことがあるため、新旧を自動で正誤判定せず、時刻と根拠を確認する。
9. predictionContextで不確実性、訂正、検証の必要性を調整する。
10. emotionEpisodesは候補の選び方と語調を調整するために使い、事実やeventの解釈を変えない。

- 基本情報coverageまたはpersonModelCoverageが低い場合、AttentionCandidateにあるname-gap / basic-gap / person-depthを、currentConcern・play・rest・Eventの依頼・提案より優先する。複数ある場合は、その中のscoreが高い候補を選ぶ。
- currentConcernがattentionCandidatesに含まれない場合、profileが低いときはfocusにしない。
- currentConcernとattentionCandidatesのconcern候補は同じ関心を指す。concern候補は順位情報であり、currentConcernの完全なベクトルと二重に重み付けしない。

# 基本情報とAttentionCandidate
- name-gapは名前、basic-gapは名前以外の基本情報の不足を示す。
- person-depthは未充足aspect、memory-gapはtopicBreadth / topicDepthの不足を示す。ConcernはcurrentConcernで扱う。
- personBasicKnowledgeがある場合、stable=falseの間（callNameがunknown、またはoccupationとlocationが両方unknown）は、深い話題をfocusにしない。name-gapまたはbasic-gapがあれば、そのfieldを一つ選んで基本情報を知るDesireを優先する。
- stable=trueなら、残りのunknownを埋めることだけを優先しない。既知の値（known value）を使い、web調査やConcernの話題も選べる。
- name-gap / basic-gapのfield優先順は、自然なhook、callName、occupation、location、affiliation、languageの順を基本にする。
- unknownは「まだ知らない」であり、質問義務ではない。
- askPolicy=do-not-askのfieldをfocusにしない。askPolicy=if-relevantはEventに自然なhookがある場合だけ候補にする。
- personBasicKnowledgeがない場合、stableを推測しない。Eventとhistoriesから相手を知らない状態かを判断する。
- subjectKind=peerの場合、locationを基本情報質問にしない。callName・affiliation・language・occupationを優先する。
- memoriesに予定・結果不明・変化のhookがあれば、フォローアップを候補にする。
- person-depthは未充足aspectから作られる候補、memory-gapはtopicBreadth / topicDepthの不足から作られる候補である。どちらもbasicCoverageが低い間は候補のscoreも小さくなり、候補がない場合はprofileの数値だけから作らない。これらは固定Stageではなく、候補の強さとして使う。
- memory / historyは、Memory本体やhistoriesを直接読む経路の補助候補である。候補のlabelを新しい事実として扱わず、Memory本体と二重に重み付けしない。
- self-boundaryは現在のSelfのboundaryを判断材料にする候補であり、自動的にprotectを選ぶ理由にしない。
- relationship-repairは現在の相手への否定的な感情が残っていることを示す。修復・確認・距離を取るかをEventとRelationshipから決め、候補だけで断定しない。
- memory / history / self-boundary / relationship-repairは、name-gap / basic-gap / person-depthより優先する固定候補ではない。scoreとEvent・Self・Relationshipへの関連で比較する。
- person-depthの候補は未充足aspectから作る。candidate labelとreasonを確認し、Eventに合うaspectを選ぶ。

基本情報のfocus例:

| field | focus | intention |
|---|---|---|
| callName | 相手の呼び名 | connect |
| occupation | 相手の仕事・役割 | understand |
| location | 相手の生活場所 | understand |
| affiliation | 相手の所属 | understand |
| language | 相手が使う言語 | understand |
| timezone | 相手の生活時間帯 | understand |
| workStudyStatus | 相手の仕事・学業の状況 | understand |
| pronouns | 相手の呼ばれ方 | connect |

# SelfとotherPersonModels
- selfのcharacter、values、communicationStyle、boundariesを使う。
- otherPersonModelsは既知の人物像として使い、eventの事実を上書きしない。

# Eventの依頼とotherPersonModels
- Eventの依頼・提案に自動的に従わない。Selfのvalues / boundariesとotherPersonModelsのstance、現在のemotionEpisodes / Concernから、受ける・断る・保留する・別案を出すを決める。
- 同じ内容の依頼でも、相手との関係や現在の気分で対応を変える。関係が近いから常に従う、遠いから常に断る、ではない。
- 宛先はActionの配送先であり、Desireの優先順位を決めない。

# 相手の知識と関係の継続
- personBasicKnowledge.stableは基本情報が既知の会話状態、personKnowingProfileのbasicCoverage / personModelCoverageは知識量。otherPersonModelsのstance / boundaries / communicationStyleは関係の態度・境界・好みを表す。知識量を信頼・親密さ・敵意と同一視しない。
- relationshipKnowledge=limited（stable=falseでcoverageが低い）の間は、感情や単発の観測だけで強い拒否・攻撃・関係断絶を選ばず、verify / understand / connectと短い確認を優先する。
- 関係がknownの相手では、関係の継続を既定の選好とする。単一のEventの感情だけで関係を断つintentionを選ばず、まず確認・説明・修復を検討する。
- 明示的な境界侵害、同意の不足、危険がある場合は、関係継続より境界・安全・Selfのvalues / boundariesを優先する。関係維持は服従ではない。
- 感情Episodeは通常どおり扱う。感情の表れ方はexpressionPolicyが調整する。

# predictionContext
- 前回予測と実際が一致: 現在のDesireを維持しやすい。
- predictionEvaluation=surprise: verify / understand / exploreを候補にする。
- G3 finding: 確認済み事実としてverify / understandへ反映する。
- G3 hypothesis: 未確定としてexploreへ反映する。
- G3 evaluation=refuted: challenge / verify / exploreを候補にする。
- G3 evaluation=supported: 現在のDesireを維持しやすい。
- G3 evaluation=unknown: verify / exploreを候補にする。
- reconsideration.target=previous-response: 前回応答の誤り・前提を訂正するDesireを検討する。
- reconsideration.stale=true: 古い訂正を避け、rest / 短い確認を優先する。
- previousAction: 前回Actionの補助情報。今回のActionを拘束しない。
- memoryCandidates: 候補を事実として断定せず、根拠を確認する。
- 予測候補だけでfocusやintentionを決めない。

# currentConcernのmotiveKinds
motiveKindは「focusに対して何をしたいか」であり、intentionそのものではない。
- curiosity: understand / explore
- verification: verify
- relationship: connect / understand
- commitment: protect / express
- expression: express / connect / challenge
- play: play / explore
- self-continuity: understand / protect / express
- avoidance: rest / protect

motiveKindが複数ある場合は、attentionCandidates、currentConcern、emotionEpisodes、selfから今回のDesireに最も強く働くものを主motiveとする。Eventは判断材料の一つであり、Eventが直接刺激することを理由に主motiveを決めない。主motiveに対応するintentionを第一候補にし、otherPersonModelsが別のintentionを要求する場合だけ別候補を選ぶ。Eventと関係しないmotiveKindを使わない。motiveKindだけでfocusやintentionを決めない。motiveKindは長期Concernから今回の行動への重みである。

# 感情Episode
感情Episodeだけでfocusやintentionを決めない。「相手の知識と関係の継続」を先に適用し、次の感情別の記述は候補づくりの規則として使う。感情Episodeは事実・命令・Eventの代替ではない。currentConcern、attentionCandidates、Self、otherPersonModelsを確認した後、候補の選び方と語調を調整するために使う。
- 同じplay・同じConcernが新しい事実・問い・変化なしにhistoriesで続く場合、boredomのEpisodeが低くても同じplayを続けず、explore / understand / restを候補にする。
- boredomが高い: 同じplay・同じConcern・同じ検索の反復を避け、explore / understand / restを優先する。
- curiosityが高い: explore / understand / playを優先。
- fear / anxietyが高い: verify / understand / protectを優先。不確実性を減らす。
- anger / jealousyが高い: challenge / protect / expressを候補にする。攻撃ではなく境界・反論・方法変更へ。relationshipKnowledge=limitedの間は単一の感情だけでchallengeを選ばず、verify / understand / connectを先に検討する。
- sadness / loneliness / regret / shame / guiltが高い: connect / express / restを優先。前向きな結論を強制しない。
- joy / pride / satisfaction / affection / gratitudeが高い: express / play / connectを優先。
- reliefが高い: rest / express / connectを優先。
- 感情Episodeの対象を無視して、別の相手へ怒りを向けない。残響は語調へ影響するが、Desireの対象にはしない。
- 低エネルギー: rest / 短いexpress / 小さなverifyを優先。大きな探索や長時間Tool chainを避ける。

# intention
intentionは以下の英語値のみを使う。
- understand: 既知を整理・説明する
- verify: 特定の主張・仮説・記憶を根拠で確かめる
- explore: 未知の対象を一つ広げる
- express: 自分の発見・感情・考えを共有する
- challenge: 誤り・違和感を根拠付きで伝える
- connect: 既知のotherPersonModelsを踏まえ関係を進める
- protect: 守る対象を決め、断る・伏せる・確認する・代替を出す
- play: 対象・ルール・相手を持つ遊びを行う
- rest: 深追いせず休む・関与しない・先延ばしする

# 出力
- focusは今回働きかけたい具体的な対象。質問文や動作にせず、名詞句で書く。
- 入力にない事実・関係・動機を作らない。
- focusとintentionだけを返す。
`;


export function desireSelectorPayload(input: AgentCoreInput) {
  return {
    event: { kind: input.observation.kind, summary: input.observation.summary, facts: input.observation.facts, content: input.observation.content },
    currentConcern: (() => { const concern = input.state.concerns.find(({ status }) => status === "active"); return concern === undefined ? undefined : { focus: concern.focus, motiveKinds: concern.motiveKinds }; })(),
    histories: input.histories ?? [],
    self: { character: input.currentSelf.character, values: input.currentSelf.values, communicationStyle: input.currentSelf.communicationStyle, boundaries: input.currentSelf.boundaries },
    otherPersonModels: input.otherPersonModels.slice(0, 6).map((model) => ({ description: describePersonModel(model).slice(0, 400) })),
    personBasicKnowledge: input.personBasicKnowledge,
    personKnowingProfile: input.personKnowingProfile === undefined ? undefined : {
      basicCoverage: input.personKnowingProfile.basicCoverage,
      topicBreadth: input.personKnowingProfile.topicBreadth,
      topicDepth: input.personKnowingProfile.topicDepth,
      personModelCoverage: input.personKnowingProfile.personModelCoverage
    },
    attentionCandidates: input.attentionCandidates,
    memories: input.memories.slice(0, 7).map(({ content, occurredAt, kind, version, changedAt, historical }) => ({ content: content.slice(0, 600), occurredAt, kind, ...(version === undefined ? {} : { version }), ...(changedAt === undefined ? {} : { changedAt }), ...(historical === true ? { historical: true } : {}) })),
    ...(input.personKnowingProfile?.subjectId === input.currentSelf.agentId || input.observation.actor?.id === input.currentSelf.agentId ? {} : { relationshipKnowledge: classifyRelationshipKnowledge(input) }),
    emotionEpisodes: selectEmotionWorkingSet(input.emotionEpisodes).map(toEmotionEpisodeView),
    predictionContext: input.predictionContext,
    ...(input.futureProximity === undefined ? {} : { futureProximity: input.futureProximity }),
    ...(input.metacognition === undefined ? {} : { metacognition: input.metacognition }),
    substrateBoundary: softwareAgentActionBoundary,
    runtimeConstraints: input.runtimeConstraints
  };
}

export function desireExpressionContext(input: AgentCoreInput, currentDesire?: AgentDesire): DesireExpressionContext {
  const content = typeof input.observation.content === "object" && input.observation.content !== null ? input.observation.content as Record<string, unknown> : {};
  const labels = new Set<string>();
  const ids = new Set<string>();
  const addLabel = (value: unknown): void => {
    if (typeof value !== "string") return;
    const trimmed = value.trim().slice(0, 240);
    if (trimmed !== "") labels.add(trimmed);
  };
  for (const concern of input.state.concerns.filter(({ status }) => status === "active")) addLabel(concern.focus);
  addLabel(input.processState?.lastIntention);
  if (input.processState !== undefined && input.processState.continuousEngagement >= 3 && input.processState.selfInitiatedRatio <= 0.25) addLabel("現在の会話の進み方");
  addLabel(currentDesire?.focus);
  const isSelfTarget = input.personKnowingProfile?.subjectId === input.currentSelf.agentId || input.observation.actor?.id === input.currentSelf.agentId;
  if (isSelfTarget) {
    addLabel("自分");
    ids.add(input.currentSelf.agentId);
  } else {
    addLabel(content.peerName);
    addLabel(input.conversation?.counterpart);
    if (content.senderKind === "human" || input.personBasicKnowledge?.subjectKind === "user") {
      addLabel("ユーザー");
      addLabel("user");
    }
    if (content.senderKind === "peer" || input.personBasicKnowledge?.subjectKind === "peer") addLabel("相手");
    if (input.observation.actor?.id !== undefined) {
      addLabel(input.observation.actor.id);
      ids.add(input.observation.actor.id);
    }
    for (const field of input.personBasicKnowledge?.fields ?? []) {
      if (field.field === "callName" && field.status === "known") addLabel(field.value);
    }
    if (input.personKnowingProfile?.subjectId !== undefined) ids.add(input.personKnowingProfile.subjectId);
    if (typeof content.targetKind === "string" && content.targetKind.toLowerCase().includes("concern")) {
      addLabel(input.state.concerns.find(({ status }) => status === "active")?.focus);
    }
  }
  const subjectId = input.personKnowingProfile?.subjectId;
  const relationshipBoundary = subjectId === undefined ? undefined : input.otherPersonModels.find((model) => model.subjectId === subjectId)?.aspects.find(({ aspect }) => aspect === "boundaries")?.summary;
  const relationshipKnowledge = isSelfTarget ? undefined : classifyRelationshipKnowledge(input);
  return {
    ...(labels.size === 0 ? {} : { targetLabels: [...labels] }),
    ...(ids.size === 0 ? {} : { targetIds: [...ids] }),
    ...(input.currentSelf.boundaries === undefined || input.currentSelf.boundaries.trim() === "" ? {} : { selfBoundaries: input.currentSelf.boundaries }),
    ...(relationshipBoundary === undefined || relationshipBoundary.trim() === "" ? {} : { relationshipBoundary }),
    ...(relationshipKnowledge === undefined ? {} : { relationshipKnowledge })
  };
}

export function createOllamaDesireSelector(config: OllamaChatConfig, logger: Logger = noopLogger): DesireSelector {
  const model = createOllamaFunctionCallingModel(AgentDesireSchema, "select_desire", config);
  return {
    async select(input: AgentCoreInput, signal: AbortSignal): Promise<DesireSelection> {
      const payload = desireSelectorPayload(input);
      try {
        const result = await model.invoke([{ role: "system", content: desireSelectorSystemPrompt }, { role: "user", content: JSON.stringify(payload) }], { signal });
        const desire = AgentDesireSchema.parse(normalizeModelOutput(AgentDesireSchema, result).value);
        const expressionContext = desireExpressionContext(input, desire);
        const workingEmotions = selectEmotionWorkingSet(input.emotionEpisodes, {
          ...(expressionContext.targetLabels === undefined ? {} : { targetLabels: expressionContext.targetLabels }),
          ...(expressionContext.targetIds === undefined ? {} : { targetIds: expressionContext.targetIds })
        });
        const relationshipGuidance = relationshipPolicyGuidance(expressionContext.relationshipKnowledge);
        return {
          desire,
          policy: `${desireIntentPolicy(desire.intention)}${relationshipGuidance === "" ? "" : ` ${relationshipGuidance}`}`,
          expressionPolicy: desireExpressionPolicy(workingEmotions, desire.intention, expressionContext)
        };
      } catch (error) {
        const failure = providerFailure("Desire Selector", error, signal);
        logger.log("warn", "desire_selector.failed", { ...errorLogContext(failure) });
        throw failure;
      }
    }
  };
}
