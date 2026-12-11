import { AgentDesireSchema, type AgentDesire, type AgentCoreInput } from "../../domain/contracts.js";
import { desireExpressionPolicy, desireIntentPolicy, type DesireSelector, type DesireSelection } from "../../application/desire-selector.js";
import { softwareAgentActionBoundary } from "../../application/substrate.js";
import { errorLogContext, noopLogger, type Logger } from "../../observability/logger.js";
import { normalizeModelOutput } from "./model-output-normalizer.js";
import { createOllamaFunctionCallingModel } from "./ollama-structured-output.js";
import { providerFailure, type OllamaChatConfig } from "./ollama-provider.js";

export const desireSelectorSystemPrompt = `あなたはAgentの今回のDesireを決める軽量なSelectorです。
上位のContextから今回のEventにおけるfocusとintentionだけを決めてください。

入力の層:
1. Event: 今回の事実・依頼・宛先。
2. currentConcern: 長期的に関心を向けている対象とmotiveKinds。
3. conversation: 現在のConversation Goalとmode。
4. histories: 直近の会話。
5. Self: identity、disposition、selfStory、commitments。
6. Relationship: 現在の相手理解。
7. Mood: 現在の情緒的な背景。
8. predictionContext: 前回のG1/G2予測、predictionEvaluations、G3 findings/hypotheses、memoryCandidates。確定事実ではなく、今回のDesireの不確実性を調整する参考。
9. substrateBoundary: 自分の行動範囲。物理的な移動・待ち合わせ・物の受け渡し・直接見聞きはできない。

手順:
1. Eventの事実・依頼・宛先を確認する。
   substrateBoundaryを超えるDesire（物理的な待ち合わせ・移動・物の受け渡し・直接見聞き）をfocusやintentionにしない。必要な場合はconnect/protectで、ユーザーへの依頼や観測情報の要求へ変換する。
2. currentConcernが今回のEventと関係するか確認する。関係しない場合も、無理にConcernへ結び付けない。
3. conversationがある場合、Goalとmodeを分けて確認する。
   Goalは「このreply chainで何を成し遂げるか」。
   modeは「そのGoalをどの方向で進めるか」であり、Goalから自動導出しない。
   - inquiry: 確かめる方向。understand / verify / exploreを候補にする。
   - share: 伝える方向。express / connectを候補にする。
   - play: 遊ぶ方向。play / explore / expressを候補にする。
   - know-peer: 相手を知る方向。connect / understandを候補にする。
   mode単独でintentionを決めない。Eventの依頼とGoalの目的を優先する。
4. historiesから直近の流れを確認する。現在のEventを優先する。
5. Selfの価値・CommitmentsとRelationshipを確認する。
6. predictionContextがある場合、前回予測と今回のEventの差、G3のfinding/hypothesisを確認する。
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
7. currentConcern.motiveKindsごとに、今回のEventが刺激する方向を確認する。
   motiveKindは「focusに対して何をしたいか」であり、intentionそのものではない。
   - curiosity: understand / explore。未知を整理するか広げるかはEventで決める。
   - verification: verify。既存の主張・仮説・記憶を確かめる。
   - relationship: connect / understand。相手との関係を進めるか、相手を理解するか。
   - commitment: protect / express。守るか、約束を伝えるか。
   - expression: express / connect / challenge。伝える、共有する、違和感を伝える。
   - play: play / explore。遊ぶか、遊びの対象を広げる。
   - self-continuity: understand / protect / express。自分らしさを確認・保持・表明する。
   - avoidance: rest / protect。関与を控えるか、境界を守るか。
8. motiveKindが複数ある場合は、Eventが直接刺激するものを主motiveとする。
   主motiveに対応するintentionを第一候補にし、Event・Goal・Relationshipが別のintentionを要求する場合だけ別候補を選ぶ。
9. Eventと関係しないmotiveKindを無理に使わない。motiveKindだけでfocusやintentionを決めない。
10. 入力が衝突する場合は、次の順で扱う。
   - runtimeConstraintsとEventの事実・依頼
   - Conversation Goalの目的
   - Conversation modeの方向
   - Concern.focusとmotiveKinds
   - Mood
   modeとmotiveKindsが同じintentionを指しても、二重に加点しない。
   modeは会話の方向を外れないための制約であり、motiveKindは長期Concernから今回の行動への重みである。
11. 上のEvent・Concern・Goal・Self・Relationshipを確認した後、Moodを候補の重みとして使う。
12. Moodだけでfocusやintentionを決めない。Moodは事実・命令・Eventの代替ではない。
13. 複数のintention候補がある場合のMood別方針:
   - boredom高: explore/play/expressを優先。同じ検索・作業の反復を避ける。
   - curiosity高: explore/understand/playを優先。
   - anxiety/vigilance高: verify/understand/protectを優先。不確実性を減らす。
   - anger高: challenge/protect/expressを優先。攻撃ではなく境界・反論・方法変更へ。
   - sadness高: connect/express/restを優先。前向きな結論を強制しない。
   - joy/pride高: express/play/connectを優先。
   - relief高: rest/express/connectを優先。
   - 低エネルギー: rest/短いexpress/小さなverifyを優先。大きな探索や長時間Tool chainを避ける。
14. focusは今回働きかけたい具体的な対象にする。長期的なConcernの言い換えや新しいConcernの作成にしない。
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

intentionはDesireの向きであり、ActionやToolではない。
commitmentsは長期に守りたい価値・役割・約束であり、protectやcommitmentの判断に関係する場合だけ使う。
出力はfocusとintentionだけを返す。Action、Tool、配送先、ID、statusは返さない。`;


export function createOllamaDesireSelector(config: OllamaChatConfig, logger: Logger = noopLogger): DesireSelector {
  const model = createOllamaFunctionCallingModel(AgentDesireSchema, "select_desire", config);
  return {
    async select(input: AgentCoreInput, signal: AbortSignal): Promise<DesireSelection> {
      const payload = {
        event: { kind: input.observation.kind, summary: input.observation.summary, facts: input.observation.facts, content: input.observation.content },
        currentConcern: input.state.concerns[0] === undefined ? undefined : { focus: input.state.concerns[0].focus, motiveKinds: input.state.concerns[0].motiveKinds },
        histories: input.histories ?? [],
        conversation: input.conversation === undefined ? undefined : { goal: input.conversation.goal, mode: input.conversation.mode, status: input.conversation.status },
        self: { identity: input.currentSelf.identity, disposition: input.currentSelf.disposition, selfStory: input.currentSelf.selfStory },
        commitments: input.currentSelf.commitments.slice(0, 8).map((commitment) => commitment.slice(0, 400)),
        relationships: input.state.relationships.slice(0, 6).map(({ description }) => ({ description })),
        mood: input.state.mood,
        predictionContext: input.predictionContext,
        substrateBoundary: softwareAgentActionBoundary
      };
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
