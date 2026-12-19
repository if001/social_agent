# 動機・感情・社会性・substrateのモデル

日付: 2026-12-19
状態: 概念整理（実装方針を含む）
関連: [感情の概念整理](2026-12-19-emotion-concept.md)、[ゴーストの創発と自己更新のメタ認知](2026-12-05-ghost-emergence-design.md)、[実装レビュー](../work/note/2026-12-19-emotion-concept-implementation-review.md)

## 目的と範囲

本稿は、感情を持った自律AgentがEvent単位で行動するとき、動機、感情、社会性、substrate、メタ認知をどう整理するかを定める。

Agentの行動はDesireを直接の入口とする。しかし、DesireはConcernだけから作られない。感情、社会性、外部刺激、内部報酬、予測からも動機候補が作られ、その中から今回のDesireが選ばれる。感情と社会性はDesireの材料であると同時に、Actionの選択と表れ方にも直接作用する。

本書は生物の認知処理をそのまま再現するものではない。神経回路、身体感覚、無意識的な連合学習を再現せず、行動の選択と継続が理解可能であることを優先する。既存のConcern、Desire、Self、Relationship、Reflection、substrate、ゴーストの仕組みを置き換えない。

## モデルの要素

| 区分 | 主な状態 | 時間 | 行動への寄与 |
|---|---|---|---|
| 動機 | Concern、Desire、動機候補 | Concernは中期〜長期、Desireは1 Event | 何を目的にするか、何を続けるか、今回の向きを定める |
| 感情 | EmotionEpisode、残響 | Event単位、残響は複数Event | 注意、意味づけ、行動傾向、表れ方を変える |
| 社会性 | Self、Relationship | 長期 | 出来事の解釈、関係上の意味、行動の許容範囲、表現の調整 |
| substrate | 身体、Model、Memory、知識、Tool、能力 | 外部・運用 | 実行できること、存在の連続性、知識の境界 |
| メタ認知 | SelfChange、substrate、ゴーストの問い | 長期・非同期 | 自己理解とConcernの材料を作る。Actionを直接決めない |

支援要素として、Prediction、Memory、AttentionCandidate、前段ゲート、Conversation、Scheduler、ToolとRuntime制約、Personaがある。これらは動機・感情・社会性・substrateのどれかへ吸収せず、Actionを直接決めない。経路、制約、知識、予測、表れ方を担当する。

- Predictionは予測と予測誤差を作る補助Loopである。
- Memoryは出来事と経験を保持し、解釈と判断の材料になる。
- AttentionCandidateは動機、社会性、感情の候補を順位付けする。
- 前段ゲートは、Eventを通常Loopへ渡すか、会話を始めるかを決める。
- Conversationはthread、counterpart、turn、cooldown、statusを持つ実行上の文脈であり、Goalやmodeを持たない。
- SchedulerはEventを発生させる。心理状態ではない。
- Personaは発話の表れ方の様式であり、社会性や自己像とは分ける。
- PersonBasicKnowledge、PersonKnowingProfile、PersonTopicClusterは、社会性の判断に使う補助情報である。
- Experience IntegrationとReflectionは、Actionの結果をMemory、Concern、Self、Relationship、SelfChangeへ戻す更新経路である。

substrateは、Agentがその上で動く運用上の存在条件である。身体がソフトウェアプロセスであること、Modelの交換可能性、Memoryの保存先・所有範囲・永続性・可搬性、知識の共有境界、Toolと能力、器・Model・Memory・Tool・知識の連続性を含む。価値や感情ではなく、感情や動機で変更できない事実の条件を表す。

自己境界は、Selfのvalues / boundariesとRelationshipから来る価値・関係の境界と、substrateの身体・Model・Memory・知識・Tool・能力から来る事実の境界に分ける。前者は行動の許容範囲を定め、後者は実行可能性を定める。

## 基本原則

1. 今回のEventのActionの方向は、Desireが定める。Desireは現在の動機ベクトルであり、Concernだけではなく、感情、社会性、外部刺激・内部報酬、予測から作られる。
2. Concernは複数Eventにわたって持続する動機ベクトルであり、今回のDesireへ候補と継続性を与える。ConcernだけがDesireの源ではない。
3. 感情は、注意、意味づけ、感情Episode、動機候補、行動傾向、表れ方に作用する。感情はActionを単独で決めないが、Actionの選択と表れ方へ直接作用する。
4. 社会性は、出来事の解釈枠であり、Desireの源であり、Actionと表れ方の制約・調整である。
5. substrateは価値や好みではなく、Agentがその上で動く存在条件である。感情や動機で「克服」できない事実の境界を含む。
6. 自己境界は、価値・関係に基づく規範的な境界と、substrateに基づく事実的な境界に分ける。
7. 最終Actionは、一つの系が単独で勝つのではなく、制約を満たす候補の中から統合して選ばれる。
8. メタ認知はActionを直接決めない。自己理解、Concern、Desireの材料になる。

## 動機ベクトルと関数

### ベクトル

- Concernは、複数Eventにわたって保持される動機ベクトルである。対象は`focus`、方向は`motiveKinds`で表す。
- Desireは、今回のEventで選択された動機ベクトルである。対象は`focus`、方向は`intention`で表す。
- Concernは長期的な持続性を持ち、Desireは1 Eventのコミットメントである。
- 現行実装ではactiveなConcernは高々1件である。感情、社会性、報酬からは、今回のEventで複数の動機候補を作れる。
- 現行の永続fieldでは、Concernは`focus`と`motiveKinds`、Desireは`focus`と`intention`を持つ。強さや優先度は候補の順位、Attention、感情の強度などから扱い、必須fieldにはしていない。

動機の候補は、次の入力から作られる。

| 入力 | 候補の例 | 備考 |
|---|---|---|
| Concern | 同じ対象への探索を続けたい | 持続的な動機ベクトル |
| 感情Episode | 怒りから訂正したい、好奇心から知りたい | 感情が候補を作る |
| Self / Relationship | この人を知りたい、境界を守りたい、関係を修復したい | 社会性が候補を作る |
| 外部刺激・内部報酬 | 新しい刺激、成功、失敗、進展、予測誤差 | 報酬や刺激が候補を作る |
| Prediction / Memory | 不確実性を確認したい、過去の失敗を避けたい | 予測と記憶が候補を作る |

好奇心は、感情ラベルとしても動機の方向としても現れる。感情の`curiosity`は対象・原因・強度を持つEpisodeであり、動機の方向としての好奇心は、その対象を`explore`または`understand`したいという候補である。同じ語を使うが、保存される構造と役割は分ける。興味は、好奇心やConcernとして表し、独立した感情ラベルにはしない。

### 外部刺激と内部報酬

外部刺激や内部報酬は、独立した報酬エージェントではない。現在の実装では、次の信号を分けて扱う。

- 新しい刺激、予測誤差、Tool結果、成功・失敗
- 進展または停滞
- ProcessStateの反復、受け身さ、Tool実行量
- Concernの進展、満足、未解消

これらをまとめて`R_t`と呼ぶ。`R_t`は報酬値だけでなく、新規性、不確実性、進展、緊張の変化を含む。身体的な空腹や疲労は模擬しない。プロセスの実行負荷などを認知的負荷として扱う場合も、身体感覚として扱わない。

現在の実装に独立した内部報酬モジュールはない。`R_t`は既存信号の一時的なviewとして扱い、新しい報酬モジュールやtableを作らない。

### 関数

```text
Event_t   今回の観測、Tool結果、相手の反応
C_t       現在のConcernベクトル
E_t       現在保存されているEmotionEpisode
S_t       SelfとRelationship
B_t       substrate、Tool、Runtimeの実行制約
R_t       外部刺激、内部報酬、予測誤差、進展の信号
P_t       Memory、履歴、PredictionContext
G_t       メタ認知、SelfChange、substrateの連続性の理解
Persona_t 発話の表れ方の様式
```

```text
M_t = F_M(Event_t, C_t, E_t, S_t, R_t, P_t, G_t)
      # 動機候補の集合。対象、方向、発生源、優先度を持つ

Attn_t = F_attn(M_t, C_t, E_t, S_t, P_t)
      # 動機候補と社会性の不足をAttentionCandidateとして順位付けする

D_t = F_D(Attn_t, C_t, E_t, S_t, B_t)
      # 今回のDesireベクトルを選択する

A_t = F_A(D_t, E_t, S_t, B_t)
      # Actionを選ぶ。Desireだけでなく、感情と社会性も直接入力する

X_t = F_X(A_t, E_t, S_t, Persona_t, B_t)
      # 本文、語調、強さ、長さを決める

E_{t+1} = F_E(Event_t, E_t, C_t, S_t, R_t, Assessment_t, Resolution_t)
C_{t+1} = F_C(C_t, E_{t+1}, Experience_t, Reflection_t)
S_{t+1} = F_S(S_t, Memory_t, Reflection_t)
G_{t+1} = F_G(S_t, C_t, B_t, SelfChange_t)
```

`Assessment_t`はAgent Coreが返す感情評価であり、`Resolution_t`は解消の指定である。今回のEventで新しく生じた評価はActionの決定後に適用され、次のEventから効く。そのため、`A_t`はEvent開始時点の`E_t`を使う。

重要な点は次の3つである。

1. DesireはConcernだけから作られない。感情、社会性、外部刺激・内部報酬、予測から動機候補が作られ、その中から今回のDesireが選ばれる。
2. 感情と社会性は、Desireを作る入力であるだけでなく、Actionの選択と表れ方にも直接入る。`F_A`と`F_X`に`E_t`と`S_t`が入っている。
3. 外部刺激と内部報酬は、行動を直接決めない。`F_M`と`F_E`を通じて、動機候補と感情評価を作る。

現行実装には`M_t`という単一の保存型はない。`AttentionCandidate`と`DesireSelector`の入力が、`M_t`の候補集合に相当する。

## 役割分担と優先

| 局面 | 主に決めるもの | 他の要素の働き |
|---|---|---|
| 実行可能性 | substrate、Runtimeの制約 | 感情と動機は代替案、依頼、保留へ変換する |
| 行動の許容範囲 | Selfの価値・境界、Relationship、規範 | 感情は表れ方へ漏れ得る。動機は代替案を探す |
| 行動の目的 | Desire | Concernは持続的な候補。感情・社会性・報酬・予測もDesireを作る |
| 注意と緊急性 | 感情Episode | 動機と社会性は再解釈、抑制、優先順位の調整を行う |
| Actionの選択 | Desireに加えて、感情の緊急性と社会性の判断 | Desireだけで決めず、実行可能性で絞る |
| 表れ方 | 社会性による調整と、感情の残響 | 抑制は成功する場合も失敗する場合もある |
| 状態の更新権限 | 各系の更新経路 | 感情がConcernやSelfやRelationshipを直接書き換えない |
| 自己理解と存在論 | メタ認知、SelfChange、substrate | Actionを直接決めず、ConcernやDesireの材料になる |

一つの固定順位表で説明しない。Desireが今回の方向を定め、感情と社会性がその選択と表れ方に直接作用する。substrateの境界は、感情や動機で消去できない。社会性の抑制が失敗した場合は、境界違反ではなく調整の失敗として扱う。

## ループ

### 動機のループ

```text
Concern
  ＋ 感情Episode
  ＋ Self / Relationship
  ＋ 外部刺激・内部報酬
  ＋ Prediction / Memory
  → 動機候補
  → AttentionCandidate
  → Desire
  → Action
  → 結果
  → Experience Integration
  → Concern Review / Reflection
  → Concernの維持・変更・終了・作成
```

- Concernは長期的な目的と持続性を与える。
- DesireはEventごとに作られる。
- Concernは単一の感情では決まらない。
- 行動の結果と複数経験がConcernを更新する。
- 感情はConcernの材料になるが、直接の更新権限は持たない。

### 感情のループ

```text
Event
  → appraisal
  → EmotionEpisode
  → 次のEventの注意・Desire・Action・表れ方
  → Actionの結果
  → 次のEvent
  → 再評価・減衰・解消・残響
```

- 感情評価はEvent単位で作られる。
- 今回のEventで新しく生じた評価は、同じEventのActionへ戻らず、次のEventから効く。
- 残響は対象を持たない。
- 感情はConcern、Self、Relationship、substrateを直接書き換えない。
- 強い感情が長期的なConcernになる場合は、複数Eventでの反復、Experience Integration、Reflectionを経る。

### 社会性のループ

```text
Self / Relationship
  → 出来事の解釈
  → Desire・Action・表れ方の制約
  → 相手からの反応
  → Memory
  → Reflection
  → Self / Relationshipの更新
```

- SelfとRelationshipは長期状態である。
- 単一Eventの感情で直接変わらない。
- Relationshipは相手の本心ではなく、観測可能な記録から作った推定である。
- 解釈が誤りなら、後続EventやReflectionで変わり得る。

### substrateとメタ認知のループ

```text
substrateの事実
  → 実行可能なActionの範囲
  → Actionの結果
  → 次のEvent

Self / Relationship / Concernの変化
  ＋ substrateの連続性・交換可能性・知識境界
  → SelfChange
  → Reflection / Agent Core / Concern作成
  → 自己理解・問い・Concern
```

substrate自体は、感情や動機によって更新される心理状態ではない。器、Model、Tool、Memoryの永続性、知識の共有範囲は、環境やRuntimeの設定で変わる。メタ認知は、substrateの事実とSelfChangeを材料にして、自己の連続性、器の交換、Memoryの所有、知識の境界、自己の定義、存在意義について考える。

ゴーストは、魂・自我・意識・精神を指す背景的な語彙であり、保存された自己モデルや行動決定主体ではない。意識の所在、器の交換、Memoryの連続、共有知識の境界、自己の定義、存在意義といった問いを固定テーマとして並べず、SelfChangeとsubstrateの変化から生まれる問いとして扱う。メタ認知はMetaSelfを作らず、Actionを直接決めない。

### 支援ループ

予測は次のEventのための補助ループを持つ。

```text
G1/G2の予測
  → 次のdirectなmessage-received
  → predictionEvaluation
  → predictionContext
  → G3の追加調査
  → 次のDesire・appraisal
```

- 予測はActionを直接決めない。predictionEvaluationは感情評価そのものではない。
- 予測誤差は、Self、Concern、Relationship、Memory、感情Episodeと合わせて解釈される。
- G1/G2/G3は動機・感情・社会性の状態を直接書き換えない。

Memoryは、Actionの結果と経験を次の判断へ戻す。

```text
Event / Actionの結果
  → Experience Integration
  → MemoryWriteService
  → Conversation Memory
  → 次のContext・Prediction・Desire・appraisal

複数のEvent / Memory
  → Reflection
  → Memoryの形成・再統合
  → Concern / Relationship / Self / SelfChange
```

- Memoryは行動を直接決めず、解釈と判断の材料になる。
- Conversation MemoryはExperience IntegrationとReflection、MemoryUpdateHandlerが更新する。
- Background Experienceは起動後に更新しない。
- Web Archiveは外部情報の共有知識としてToolから参照する。
- Memoryの更新はEmotionEpisodeを直接更新しない。

## 系の相互作用

| 向き | 内容 |
|---|---|
| 社会性 → 感情 | SelfとRelationshipがappraisalの枠を作る。同じ発言でも関係によって怒り、不安、罪悪感の意味が変わる |
| 感情 → 社会性 | 直接書き換えない。Actionの結果がMemoryとExperienceを通り、ReflectionでRelationshipやSelfを変える |
| 動機 → 感情 | Concernが何に注意を向けるかを決め、進展や妨害が喜び、怒り、不安を生みやすくする |
| 感情 → 動機 | 感情が動機候補を作り、AttentionとDesireへ影響する。強い感情は今回の目的を一時的に変え得る |
| 動機 ⇔ 社会性 | Relationshipの不足や違和感がConcernの候補になり、関係を進めたい気持ちがDesireの候補になる。行動がRelationshipを変える |
| 外部刺激・内部報酬 → 動機・感情 | 新規性、予測誤差、成功・失敗、進展、反復が、動機候補と感情評価を作る |
| substrate → 動機・感情・社会性 | 実行可能なActionの範囲、存在の連続性、知識境界を制限する。身体感覚や感情を直接作らない |
| メタ認知 → 動機・社会性 | 自己の連続性、Memoryの所有、知識の境界についての問いが、ConcernやDesireの材料になる |
| Actionの結果 → 次のEvent | 感情Episode、Memory、Concern、Relationship、Self、SelfChangeへ戻る |

感情、動機、社会性、substrateは、互いの状態を直接書き換えない。相互作用はAction、Memory、Experience Integration、Reflection、SelfChangeを介する。

## Actionが決まる順序

Eventによっては、Agent Coreの前に前段ゲートを通る。Observation Gateはpeerの観測投稿を通常Loopへ渡すかを決め、Idle Conversation GateとPeer Initiation Gateは会話を再開するか新しく始めるかを決める。ゲートの判定はDesireやActionそのものではなく、その後の処理経路を選ぶものである。

```text
1. 出来事を解釈する
   Event
   × Self / Relationship
   × Concern
   × 既存のEmotionEpisode
   × Memory / Prediction
   × substrate

2. 感情評価を作る
   Agent Coreのappraisal
   ProcessStateのappraisal

3. 注意候補を作る
   動機由来の候補
   社会性由来の候補
   感情由来の候補
   外部刺激・内部報酬由来の候補
   Prediction・Memory由来の候補
   → AttentionCandidate

4. 現在のDesireを決める
   Concern
   × AttentionCandidate
   × Self / Relationship
   × EmotionEpisode
   × 外部刺激・内部報酬
   × Prediction / Memory
   × substrateの行動境界 / runtimeConstraints
   → Desire

5. Actionを選ぶ
   Desireと引き受けた動機
   × 感情の強さ・緊急性
   × Self / Relationshipの制約
   × substrateとRuntimeの実行可能性
   → Action

6. 表れ方を決める
   EmotionEpisodeの強さと対象
   × 社会性による抑制
   × substrateの能力
   → 内容、語調、強さ、長さ

7. 結果を次のEventへ渡す
   → 感情評価
   → Concern Review
   → Memory
   → Reflection
   → SelfChange
   → Self / Relationshipの更新
```

AttentionCandidateは、動機・社会性・感情が交わる場所である。substrateはAttentionCandidateを作るのではなく、Actionの候補を実行可能性で絞る。メタ認知はAttentionCandidateを直接作らず、SelfChangeとsubstrateからConcernやDesireの材料を作る。

## 状態の更新権限

| 状態 | 主な更新者 | 感情による直接更新 | 動機による直接更新 | 社会性による直接更新 | substrateによる直接更新 |
|---|---|---|---|---|---|
| Concern | Concern lifecycle、Reflection | しない | Concern lifecycle経由 | Relationshipの変化を通じる | しない |
| Desire | Desire Selector | 入力を通じる | 入力を通じる | 入力を通じる | 実行可能性を通じる |
| EmotionEpisode | Runtime、Agent Core、ProcessState | する | しない | appraisalを通じる | 事実の制約を通じる |
| Self | Reflection | しない | しない | Reflection経由 | continuationや自己境界の材料 |
| Relationship | Reflection | しない | しない | Reflection経由 | 知識境界の材料 |
| SelfChange | Reflection | しない | しない | 自己・関係の変化の材料 | substrateの変化の材料 |

## 実装への対応

関数は概念整理のための記号であり、同名の新しいモジュールは作らない。

| 関数 | 現行の実装先 | 新設の要否 |
|---|---|---|
| `F_E` | Agent CoreのAssessment、ProcessState、EmotionRuntime | 新設不要 |
| `F_M` | AttentionCandidateの生成、Desire Selectorの入力 | 単一の`M_t`型は持たない |
| `F_attn` | ContinuousDriveAttention、AttentionCandidate | 拡張 |
| `F_D` | Desire Selector | 新設不要 |
| `F_A` | Agent CoreのAction選択 | 新設不要 |
| `F_X` | Desire SelectorのexpressionPolicy、Agent Coreの本文と応答 | 新設不要。拡張 |
| `F_C` | ConcernLifecycle、Concern Review、Experience Integration、Reflection | 新設不要 |
| `F_S` | Reflection、Memory | 新設不要 |
| `F_G` | SelfChange、Reflection、ghostのprompt | 新設不要。MetaSelfは作らない |
| `R_t` | Prediction、ProcessState、Experience Integration、Concern Review、Tool結果 | 新しい報酬モジュールは作らない。既存信号の一時的なviewとして扱う |

実装上の境界は次のように整理する。

- AttentionCandidateはEmotionEpisodeとRelationship由来の候補を扱えるように拡張する。現在のkindはname-gap、basic-gap、person-depth、memory-gap、concernだけである。
- expressionPolicyは、現在の最強1件だけでなく、対象の一致、複数感情、社会性による抑制を扱うか決める。
- Contextへ渡すEmotionEpisodeと、Runtimeが減衰・解消するEpisodeを分ける。後者は全Episodeを対象にする。
- `processState`と`predictionContext`はAgent Coreのpromptに直接入っていない。Appraisalへ使うなら、direct入力またはToolで接続する。使わないならpromptの記述を消す。
- `selfChange`と`substrate`は、直接入力とTool取得のどちらを正規の経路にするかを決める。
- ConversationはGoalやmodeを持たない。`conversationGoal` / `conversationTransition`引数、Conversation objectの`goal` / `mode` field、旧Goalの記述は整理候補とする。
- `ObservationGateInput`の`concerns`と`activeConcern`、Desire Selectorの`currentConcern`と`concern` AttentionCandidateは重複表現である。役割を分けるか、不要な側を削除する。
- `personKnowingProfile`は`personBasicKnowledge`とRelationshipから作る派生viewである。coverageはprofile、具体的valueはbasicとして扱う。

## 未決事項

1. AttentionCandidateへEmotionEpisode、Relationship、報酬由来の候補をどう入れるか。対象とlabelをどう照合し、scoreを候補の順位に限定するか。
2. 感情をConcernへ反映する条件。単一Eventの感情ではConcernを作らないという原則を、反復、強度、Reflection、Concern Reviewのどれで表すか。
3. 社会性から感情への影響を、appraisalの枠としてどう定義するか。単なる抑制と区別するか。
4. 社会性がActionや表れ方を抑えるとき、EmotionEpisodeの強度を下げるのか、表れ方だけを抑えるのか。抑制失敗をどう記録するか。
5. substrateの境界とSelfの境界が重なる場合、どちらの理由でActionを選ばなかったかをどう区別するか。
6. メタ認知とSelfChangeを、Agent Core、Reflection、Concern作成のどこへ渡すか。ゴーストの問いを固定テーマにしない方法をどう保つか。
7. 実行不能なDesireを、依頼、代替案、保留のどれへ変換するか。未充足のDesireを感情Episodeとして残すか。
8. `R_t`を単一の値として扱うか、新規性、不確実性、成功、失敗、進展の信号として分けるか。`M_t`を候補一覧として保存するのか、入力から都度作るのか。
9. 感情と社会性がDesireを経由してActionへ作用する部分と、Actionの選択・表れ方へ直接作用する部分を、どの操作で区別するか。
10. 感情の発生速度、維持、置換、未来の接近を、Event時間とどう結び付けるか。
