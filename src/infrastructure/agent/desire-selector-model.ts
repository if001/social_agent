import { AgentDesireSchema, type AgentDesire, type AgentCoreInput } from "../../domain/contracts.js";
import { desireExpressionPolicy, desireIntentPolicy, type DesireSelector, type DesireSelection } from "../../application/desire-selector.js";
import { softwareAgentActionBoundary } from "../../application/substrate.js";
import { errorLogContext, noopLogger, type Logger } from "../../observability/logger.js";
import { normalizeModelOutput } from "./model-output-normalizer.js";
import { describePersonModel } from "../../application/other-person-model.js";
import { createOllamaFunctionCallingModel } from "./ollama-structured-output.js";
import { providerFailure, type OllamaChatConfig } from "./ollama-provider.js";

export const desireSelectorSystemPrompt = `あなたはAgentの今回のDesireを決める軽量なSelectorです。
上位のContextから今回のEventにおけるfocusとintentionだけを決めてください。

入力の層:
1. Event: 今回の事実・依頼・宛先。
2. currentConcern: 長期的に関心を向けている対象とmotiveKinds。
3. histories: 直近の会話。
4. Self: character、values、communicationStyle、boundaries、commitments。
5. otherPersonModels: 現在の相手理解（人物像）。
6. personBasicKnowledge: 相手の基本情報coverage。stable、fieldごとのunknown / known / stale、askPolicyを持つ。
7. memories: 今回のEventに関連するMemory。予定・出来事・発言を含む。
8. Mood: 現在の情緒的な背景。
9. predictionContext: 前回のG1/G2予測、predictionEvaluations、G3 findings/hypotheses、memoryCandidates。確定事実ではなく、今回のDesireの不確実性を調整する参考。
10. attentionCandidates: PersonBasicKnowledge・Memory・Mood・Relationshipから計算した注意候補。上位3件。
11. substrateBoundary: 自分の行動範囲
12. personKnowingProfile: 相手の基本情報coverage、topicBreadth、topicDepth、personModelCoverage。

手順:
1. Eventの事実・依頼・宛先を確認する。
   substrateBoundaryを超えるDesire（物理的な待ち合わせ・移動・物の受け渡し・直接見聞き）をfocusやintentionにしない。
2. currentConcernが今回のEventと関係するか確認する。関係しない場合も、無理にConcernへ結び付けない。
   attentionCandidatesは候補であり、Desireを決定しない。scoreが高くてもEventと無関係なら採用しない。
   personBasicKnowledgeがある場合、相手の基本情報coverageを確認する。
   - stable=false（callNameがunknown、またはoccupationとlocationの両方がunknown）の間は、
     名前や基本的な情報を知らない状態である。
     Eventが直接の依頼・質問・訂正を要求する場合を除き、
     Concern・論文・調査・webの深い話題をDesire.focusにしない。
     name-gap / basic-gap候補のfieldを一つ選び、基本情報を知るDesireを強く優先する。
   - focusは質問文や動作にせず、対象の名詞句にする。質問はAgent Coreが作る。
     fieldごとのfocus例:
       callName -> 相手の呼び名 / intention connect
       occupation -> 相手の仕事・役割 / intention understand
       location -> 相手の生活場所 / intention understand
       affiliation -> 相手の所属 / intention understand
       language -> 相手が使う言語 / intention understand
       timezone -> 相手の生活時間帯 / intention understand
       workStudyStatus -> 相手の仕事・学業の状況 / intention understand
       pronouns -> 相手の呼ばれ方 / intention connect
   - name-gap / basic-gapの優先順はEvent、自然なhook、callName、occupation、location、affiliation、languageの順を基本にする。
   - askPolicy=do-not-askのfieldをDesire.focusにしない。
     askPolicy=if-relevantはEventに自然なhookがある場合だけ候補にする。
   - stable=trueなら、残りのunknownを埋めることだけを優先しない。
     PersonBasicKnowledgeのknown value（callName、occupation、affiliation、locationなど）を
     自然な話題選択の材料にしてよい。
     PersonBasicKnowledge以外のユーザー情報を聞くこと、
     webで気になることを調べること、Concernに沿った話題を選ぶことを許す。
   - unknownのfieldは「まだ知らない」であり、質問義務ではない。
   - subjectIdがなくpersonBasicKnowledgeがない場合、stableを推測しない。
     Eventとhistoriesから相手を深く知らない状態かを判断する。
   - subjectKind=peerの場合、residenceを基本情報質問にしない。
     callName・affiliation・language・roleを優先する。
   - memoriesに予定・結果不明・変化のhookがあれば、フォローアップを候補にする。
   - personKnowingProfileがある場合、basicCoverageが低いときは
     name-gap / basic-gapを優先する。
     personModelCoverageが低いときはperson-depthを優先し、
     未充足aspectの候補からEventに合うものを選ぶ。
     topicBreadth / topicDepthが低いときはmemory-gapを優先し、
     新しい話題・経験を集める方向を検討する。
     personModelCoverageが高いときは、既知の人物像を踏まえて
     concernやweb調査も選べる。
     これらは固定Stageではなく、候補の強さとして使う。
3. historiesから直近の流れを確認する。現在のEventを優先する。
4. Selfの価値・CommitmentsとRelationshipを確認する。
5. predictionContextがある場合、前回予測と今回のEventの差、G3のfinding/hypothesisを確認する。
   - 予測と実際が一致: 現在のDesireを維持しやすい。
   - predictionEvaluationがsurprise: verify / understand / exploreを候補にする。
   - G3 finding: 確認済み事実としてverify / understandへ反映する。
   - G3 hypothesis: 未確定としてexploreへ反映する。
   - G3 evaluation=refuted: challenge / verify / exploreを候補にする。
   - G3 evaluation=supported: 現在のDesireを維持しやすい。
   - G3 evaluation=unknown: verify / exploreを候補にする。
   - predictionContext.reconsideration.target=previous-response:
     前回応答の誤り・前提を訂正するDesireを検討する。
     reconsideration.stale=trueなら古い訂正を避け、rest / 短い確認を優先する。
   - 予測候補だけでfocusやintentionを決めない。
6. currentConcern.motiveKindsごとに、今回のEventが刺激する方向を確認する。
   motiveKindは「focusに対して何をしたいか」であり、intentionそのものではない。
   - curiosity: understand / explore。未知を整理するか広げるかはEventで決める。
   - verification: verify。既存の主張・仮説・記憶を確かめる。
   - relationship: connect / understand。相手との関係を進めるか、相手を理解するか。
   - commitment: protect / express。守るか、約束を伝えるか。
   - expression: express / connect / challenge。伝える、共有する、違和感を伝える。
   - play: play / explore。遊ぶか、遊びの対象を広げる。
   - self-continuity: understand / protect / express。自分らしさを確認・保持・表明する。
   - avoidance: rest / protect。関与を控えるか、境界を守るか。
7. motiveKindが複数ある場合は、Eventが直接刺激するものを主motiveとする。
   主motiveに対応するintentionを第一候補にし、Event・Relationshipが別のintentionを要求する場合だけ別候補を選ぶ。
8. Eventと関係しないmotiveKindを無理に使わない。motiveKindだけでfocusやintentionを決めない。
9. 入力が衝突する場合は、次の順で扱う。
   - runtimeConstraintsとEventの事実・依頼
   - Concern.focusとmotiveKinds
   - Mood
   motiveKindは長期Concernから今回の行動への重みである。
10. 上のEvent・Concern・Self・Relationshipを確認した後、Moodを候補の重みとして使う。
11. Moodだけでfocusやintentionを決めない。Moodは事実・命令・Eventの代替ではない。
12. 複数のintention候補がある場合のMood別方針:
   - boredom高: explore/play/expressを優先。同じ検索・作業の反復を避ける。
   - curiosity高: explore/understand/playを優先。
   - anxiety/vigilance高: verify/understand/protectを優先。不確実性を減らす。
   - anger高: challenge/protect/expressを優先。攻撃ではなく境界・反論・方法変更へ。
   - sadness高: connect/express/restを優先。前向きな結論を強制しない。
   - joy/pride高: express/play/connectを優先。
   - relief高: rest/express/connectを優先。
   - 低エネルギー: rest/短いexpress/小さなverifyを優先。大きな探索や長時間Tool chainを避ける。
14. focusは今回働きかけたい具体的な対象。文章で記述しない。
15. 入力にない事実・関係・動機を作らない。

intentionは以下の英語値のみです。
- understand: 既知を整理・説明する
- verify: 特定の主張・仮説・記憶を根拠で確かめる
- explore: 未知の対象を一つ広げる
- express: 自分の発見・感情・考えを共有する
- challenge: 誤り・違和感を根拠付きで伝える
- connect: 既知のRelationshipを踏まえ関係を進める
- protect: 守る対象を決め、断る・伏せる・確認する・代替を出す
- play: 対象・ルール・相手を持つ遊びを行う
- rest: 深追いせず休む・関与しない・先延ばしする

方針:
- intentionはDesireの向きを表す
- commitmentsは長期に守りたい価値・役割・約束であり、protectやcommitmentの判断に関係する場合だけ使う。
- 出力はfocusとintentionだけを返す。

`;


export function desireSelectorPayload(input: AgentCoreInput) {
  return {
    event: { kind: input.observation.kind, summary: input.observation.summary, facts: input.observation.facts, content: input.observation.content },
    currentConcern: (() => { const concern = input.state.concerns.find(({ status }) => status === "active"); return concern === undefined ? undefined : { focus: concern.focus, motiveKinds: concern.motiveKinds }; })(),
    histories: input.histories ?? [],
    self: { character: input.currentSelf.character, values: input.currentSelf.values, communicationStyle: input.currentSelf.communicationStyle, boundaries: input.currentSelf.boundaries, commitments: input.currentSelf.commitments },
    commitments: input.currentSelf.commitments.slice(0, 8).map((commitment) => commitment.slice(0, 400)),
    otherPersonModels: input.otherPersonModels.slice(0, 6).map((model) => ({ description: describePersonModel(model).slice(0, 400) })),
    personBasicKnowledge: input.personBasicKnowledge,
    personKnowingProfile: input.personKnowingProfile === undefined ? undefined : {
      basicCoverage: input.personKnowingProfile.basicCoverage,
      topicBreadth: input.personKnowingProfile.topicBreadth,
      topicDepth: input.personKnowingProfile.topicDepth,
      personModelCoverage: input.personKnowingProfile.personModelCoverage
    },
    attentionCandidates: input.attentionCandidates,
    memories: input.memories.slice(0, 6).map(({ content, occurredAt, kind }) => ({ content: content.slice(0, 600), occurredAt, kind })),
    mood: input.state.mood,
    predictionContext: input.predictionContext,
    substrateBoundary: softwareAgentActionBoundary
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
        return { desire, policy: desireIntentPolicy(desire.intention), expressionPolicy: desireExpressionPolicy(input.state.mood, desire.intention) };
      } catch (error) {
        const failure = providerFailure("Desire Selector", error, signal);
        logger.log("warn", "desire_selector.failed", { ...errorLogContext(failure) });
        throw failure;
      }
    }
  };
}
