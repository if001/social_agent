# 動機・感情・社会性・substrateの設計

- D-57：DesireはEvent、Concern、感情Episode、社会性、予測から生成され、Desire Selectorが一つ決め、Agent CoreがActionを選ぶ。
- D-60：受け身のやり取りが続くだけではangerを生成しない。ProcessStateは反復からboredomを作り、angerは現在のEventとContextから価値・境界・意図への具体的な妨害を評価できる場合だけAgent Coreが返す。受け身の`continuousEngagement`と`selfInitiatedRatio`は観測値として残すが、anger・Attention候補・感情対象ラベルを自動生成しない。

## 要件との関係

- FR-3、FR-9、FR-43、FR-66、FR-130、AC-36

## 目的と範囲

本稿は、感情を持った自律AgentがEvent単位で行動するとき、動機、感情、社会性、substrate、メタ認知をどう整理するかを定める。

Agentの行動はDesireを直接の入口とする。しかし、DesireはConcernだけから作られない。感情、社会性、外部刺激、内部報酬、予測からも動機候補が作られ、その中から今回のDesireが選ばれる。感情と社会性はDesireの材料であると同時に、Desire Selectorが作るActionと表れ方の方針に作用する。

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
3. 感情は、注意、意味づけ、感情Episode、動機候補、行動傾向、表れ方に作用する。感情はActionを単独で決めないが、Actionの選択と表れ方へ作用する。その判断はDesire Selectorが方針へ組み込む。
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
- ProcessStateの反復、Tool実行量（活動量）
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
      # Desire、DesirePolicy、expressionPolicyを選択する

A_t = F_A(D_t, DesirePolicy_t, Event_t, B_t)
      # DesirePolicyの範囲で実行可能なActionを具体化する

X_t = F_X(A_t, ExpressionPolicy_t, Persona_t, B_t)
      # expressionPolicyとPersonaから本文、語調、強さ、長さを決める

E_{t+1} = F_E(Event_t, E_t, C_t, S_t, R_t, Assessment_t, Resolution_t)
C_{t+1} = F_C(C_t, E_{t+1}, Experience_t, Reflection_t)
S_{t+1} = F_S(S_t, Memory_t, Reflection_t)
G_{t+1} = F_G(S_t, C_t, B_t, SelfChange_t)
```

`Assessment_t`はAgent Coreが返す感情評価であり、`Resolution_t`は解消の指定である。今回のEventで新しく生じた評価はActionの決定後に適用され、次のEventから効く。そのため、`A_t`はEvent開始時点の`E_t`を使う。Agent Core promptは、未解消の原因・対象を今回Eventで再評価してよいこと、今回返す評価はAction決定後に保存され次Eventから効き現在のActionには使わないことを明記する。入力済みemotionEpisodesとrewardSignalsは感情評価と未解消原因の再評価にだけ使い、Actionは決定済みのDesirePolicyとexpressionPolicyに従う。

`E_t`と`S_t`がActionと表現へ与える直接の作用は、Desire Selectorが`DesirePolicy`と`expressionPolicy`を作る段階で反映する。Agent Coreは決定済みの方針を再評価せず、その範囲でActionを具体化する。

重要な点は次の3つである。

1. DesireはConcernだけから作られない。感情、社会性、外部刺激・内部報酬、予測から動機候補が作られ、その中から今回のDesireが選ばれる。
2. 感情と社会性は、Desireを作る入力であるだけでなく、Desire Selectorが`DesirePolicy`と`expressionPolicy`へ組み込む。Agent Coreはその方針の範囲でActionと表れ方を決め、同じ重み付けを再評価しない。
3. 外部刺激と内部報酬は、行動を直接決めない。`F_M`と`F_E`を通じて、動機候補と感情評価を作る。

現行実装には`M_t`という単一の保存型はない。`AttentionCandidate`と`DesireSelector`の入力が、`M_t`の候補集合に相当する。

## 役割分担と優先

| 局面 | 主に決めるもの | 他の要素の働き |
|---|---|---|
| 実行可能性 | substrate、Runtimeの制約 | 感情と動機は代替案、依頼、保留へ変換する |
| 行動の許容範囲 | Selfの価値・境界、Relationship、規範 | 感情は表れ方へ漏れ得る。動機は代替案を探す |
| 行動の目的 | Desire | Concernは持続的な候補。感情・社会性・報酬・予測もDesireを作る |
| 注意と緊急性 | 感情Episode | 動機と社会性は再解釈、抑制、優先順位の調整を行う |
| Actionの選択 | DesireとDesirePolicy | 感情と社会性の判断はDesire SelectorがPolicyへ入れる。実行可能性で絞る |
| 表れ方 | expressionPolicy | 感情の強さ、残響、相手についての知識状態を使う |
| 状態の更新権限 | 各系の更新経路 | 感情がConcernやSelfやRelationshipを直接書き換えない |
| 自己理解と存在論 | メタ認知、SelfChange、substrate | Actionを直接決めず、ConcernやDesireの材料になる |

一つの固定順位表で説明しない。Desireが今回の方向を定め、Desire Selectorが感情と社会性を方針へ組み込む。substrateの境界は、感情や動機で消去できない。社会性の抑制が失敗した場合は、境界違反ではなく調整の失敗として扱う。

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

## 社会性による感情の表れ方の調整

相手をどれだけ知っているかは、新しい数値や永続fieldを作らず、既存の状態から判断する。

- PersonBasicKnowledgeの`stable`とfieldのstatus
- PersonKnowingProfileの`basicCoverage`と`personModelCoverage`
- person_modelの`stance`、`boundaries`、`communicationStyle`

知識量は信頼・親密さ・敵意ではない。`stable`は基本情報が既知であることを示し、関係の安全や相手の善意を保証しない。関係の態度は`stance`、許容範囲は`boundaries`、好みは`communicationStyle`から読む。

実装はこの状態を永続化せず、`relationshipKnowledge`として都度求める。`stable=true`、または`basicCoverage` / `personModelCoverage`が0.5以上なら`known`、それ以外を`limited`とする。

### limited

- 感情Episodeは通常どおり発生させ、internal intensityと原因を変更しない
- `expressionPolicy`の強度を低くし、強い断定・拒絶・攻撃・過度な親密表現を抑える
- 単一の感情や推測だけでchallengeやprotect（拒否・距離取り）を選ばない
- verify、understand、connect、短い確認を優先する
- 未知を低い信頼や敵意として扱わない

### known

- 関係の継続を既定の選好とする
- 単一Eventの感情だけで関係を断つ表現や強い断定を避ける
- まず確認・説明・修復を候補にする
- 明示的な境界侵害、同意の不足、危険がある場合は、関係継続より境界と安全、Selfのvalues / boundariesを優先する
- 関係維持は服従ではない

関係継続はAttentionCandidateのscoreで競わせる候補にしない。感情と社会性の判断はDesire Selectorが`DesirePolicy`と`expressionPolicy`へ入れ、Agent Coreはその範囲でActionを具体化する。

### 感情の作動集合

複数の感情Episodeは保存する。一方、今回のAttention、Desire、表れ方に使うのは作動集合だけとする。作動集合はDesireを選ぶ前のEvent Contextから一度だけ求め、Attention、Desire Selector、expressionPolicy、Agent Coreの感情viewで同じ集合を使う。

- active / residualのEpisodeから最大5件を選ぶ
- 現在のEventの対象に一致するEpisodeを優先する
- 次に強度、新しさで選ぶ
- 同じ感情・同じ対象・同じstatusのEpisodeは作動集合では1件にまとめる
- 作動集合に選ばれないEpisodeは、内部の感情として保持するが、今回のAction・表れ方を決める根拠に使わない
- 原因ごとの解消は元のEpisodeで行う

詳細は[emotion.md](emotion.md)の「行動で使う感情の作動集合」で定める。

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

4. 今回のDesireと方針を決める
   Concern
   × AttentionCandidate
   × Self / Relationship
   × EmotionEpisodeの作動集合
   × 外部刺激・内部報酬
   × Prediction / Memory
   × substrateの行動境界 / runtimeConstraints
   → Desire、DesirePolicy、expressionPolicy

5. Actionを選ぶ
   Desire
   × DesirePolicy
   × Event
   × substrateとRuntimeの実行可能性
   → Action

6. 表れ方を決める
   Action
   × expressionPolicy
   × Persona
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

## 設計上の決定

感情を持った自律Agentを作る目的に照らし、実装前に決める論点を次のように確定する。実装時に数値、API、promptを調整しても、この判断は維持する。

判断の基準は次の5つである。

- 感情を消去せず、対象と時間を持つ状態として保つ。
- 単一Eventの感情で、長期的なConcern、Self、Relationshipを直接壊さない。
- 実行可能性と境界を偽らない。感情や動機の強さで、できない行動をしたことにしない。
- 社会性による抑制が成功する場合と失敗する場合の両方を表現できる。
- 人間の認知を細かく再現せず、自律Agentの行動選択に必要な最小の機能へ絞る。

1. **AttentionCandidateの扱い**  
   候補はConcern、EmotionEpisode、Self / Relationship、外部刺激・内部報酬、Predictionから作る。候補は発生源、対象、理由を保持し、scoreは順位付けだけに使う。感情と動機を一つの全体的な数値へまとめない。

2. **感情からConcernへの経路**  
   単一Eventの感情だけでConcernを作成・終了しない。感情は今回のDesireとEpisodeを作る。長期のConcernへ反映する場合は、複数Eventでの反復、強度、Experience Integration、Concern Review、Reflectionの根拠を使う。

3. **社会性から感情への影響**  
   社会性はappraisalの枠であり、出来事の意味と感情の生じ方を変える。同時にActionと表れ方を制約・調整する。既存のEmotionEpisodeを直接消去しない。

4. **抑制と表れ方**  
   社会性がActionを拒否・抑制することと、EmotionEpisodeの強度を下げることは別である。抑制はActionと表れ方に適用し、抑制の成功・失敗と残響の漏れを記録できるようにする。抑制が成功しても、感情が内部から消えるとは限らない。

5. **自己境界とsubstrateの境界**  
   SelfとRelationshipは「何が許されるか」を定め、substrateは「何が実行可能か」を定める。両方が関係する場合は、両方の理由を残す。感情や動機はsubstrateの事実的な制約を破れない。

6. **メタ認知とゴースト**  
   メタ認知はSelfChangeとsubstrateから生じる自己理解の問いである。MetaSelfや固定のゴーストテーマを持たない。必要な場合だけ使い、ConcernやDesireの材料になるが、Actionを直接決めない。

7. **実現不能なDesire**  
   Desireはsubstrateと矛盾したまま存在してよい。実現不能な場合は、Actionを依頼、代替案、保留へ変換する。実行したように扱わない。未充足のDesireは感情Episodeになり得るが、自動的に削除しない。

8. **`R_t`と`M_t`の扱い**  
   `R_t`はPrediction（directな現在Event評価とG3結果）、ProcessState、Experience Integrationが形成したMemory、Concern Activity、Tool結果から作る一時的な信号viewとする。`M_t`は今回の動機候補の集合であり、永続状態にしない。新しい報酬モジュール、報酬table、`M_t`専用tableは作らない。

9. **Desire経由と直接作用**  
   感情と社会性は、Desireを作る入力であり、Desire SelectorがDesirePolicyとexpressionPolicyへ組み込む。Agent Coreは決定済みの方針を再評価しない。感情の作用は注意、緊急性、行動傾向、表れ方であり、社会性の作用は解釈、許容範囲、行動の制約、表現の調整である。どちらも他の状態を直接書き換えない。優先順位は固定せず、実行可能性と境界で絞った候補を統合して決める。

10. **時間モデル**  
    感情の時間はEventを単位とする。Eventの間で感情を自律的に進化させない。発生、維持、強化はEventでのappraisal、反復、未解消の原因として表し、減衰と残響はEventごとに適用する。置換は新しいappraisalと解消の組み合わせで表す。未来の接近は、Event、Prediction、Scheduled Taskに含まれる情報として扱う。

11. **対象の同一性**  
    対象を既存のIDへ解決できる場合は、subject、self、concern、event、activityなどのcanonical IDを優先する。解決できない場合だけ自然言語のlabelを使う。解消の照合はIDを優先し、IDを推測して作らない。

## 実装への対応

関数は概念整理のための記号であり、同名の新しいモジュールは作らない。

| 関数 | 現行の実装先 | 新設の要否 |
|---|---|---|
| `F_E` | Agent CoreのAssessment、ProcessState、EmotionRuntime | 新設不要 |
| `F_M` | AttentionCandidateの生成、Desire Selectorの入力 | 単一の`M_t`型は持たない |
| `F_attn` | ContinuousDriveAttention、AttentionCandidate | 拡張 |
| `F_D` | Desire Selector | 新設不要 |
| `F_A` | Desire SelectorのDesirePolicyとAgent CoreのAction具体化 | 新設不要 |
| `F_X` | Desire SelectorのexpressionPolicy、Agent Coreの本文と応答 | 新設不要。拡張 |
| `F_C` | ConcernLifecycle、Concern Review、Experience Integration、Reflection | 新設不要 |
| `F_S` | Reflection、Memory | 新設不要 |
| `F_G` | SelfChange、Reflection、ghostのprompt | 新設不要。MetaSelfは作らない |
| `R_t` | Prediction（directな現在評価とG3結果）、ProcessState、Experience Integrationが形成したMemory、Concern Activity、Tool結果 | 新しい報酬モジュールは作らない。既存信号の一時的なviewとして扱う |

- Relationship / Concernの社会性入力は、Agent Core promptへ全件を常時投入せず、必要なときに`relationship_search` / `interaction_context_get` / `concern_get`で取得する。対象は現在のEventの相手とownerに限定し、第三者のRelationshipは自動評価しない。現在のEventと無関係な第三者情報を常時promptへ入れると、現在の事実・宛先より優先されるため、Tool取得に限定する。現在の相手はIssue 388のruntime-bound subjectで解決し、actorが不明でもownerへはfallbackしない。
- Agent Coreは`processState`をpromptへ直接渡す。
- `rewardSignals`は、進展、失敗、Tool失敗、ProcessStateの反復・Tool量（活動量）、G3のfindings/hypotheses/evaluations、Experience Integrationが形成したMemory、Prediction誤差から作る一時的な`R_t` viewとして、AttentionCandidateとAgent Coreの感情評価へ渡す。保存状態にはしない。Prediction誤差はdirectなmessage-receivedの現在Event評価だけを使い、idle・peer observed・scheduled・G3などの非direct Eventでは直前のdirect messageの誤差を再利用しない。
- Concernの進展は、確定したConcern Activity（successorのderived、satisfiedでのdeactivated）から作る。未解消はreviewed keepから作る。既存の`state_changes`にConcern差分がある場合はfallbackとして併用する。Experience IntegrationはMemoryを形成した場合だけ独立signalにし、Experience内容そのものはEvent Experience・Memory・Observationから扱う。
- `predictionContext`全体はDesire Selectorの入力として扱い、Agent Coreのpromptへ戻さない（Issue 256）。Prediction誤差は`R_t`に含め、感情評価にはそのID-freeのsignalだけを渡す。directなmessage-receivedでは、`beforeResponse`で現在Eventに対する評価が得られた後に`R_t`とAttentionCandidateを更新する。Runtime-onlyの候補poolはAgentCoreInputへ渡さない。
- Agent CoreとProcessStateが同じ感情・対象・原因を返した場合、RuntimeはAgent Coreの評価を残し、ProcessStateの重複を加算しない。対象同一性はcanonical target IDを優先し、IDがない場合だけlabel比較する。
- EmotionEpisodeはactive / residualの全件をRuntimeの減衰・解消に使う。AttentionCandidate、Desire Selectorの入力、expressionPolicy、Agent Coreのmodel viewは作動集合（最大5件）を使う。作動集合の外のEpisodeは保持するが、今回の判断根拠にしない。activeは対象を持ち原因は既知時のみ、residualはtargetKind / targetLabel / causeLabelを持たないviewであり、modelは対象や原因を補わない。
- ProcessStateは、同じ意図・同じTool結果の反復からboredomを作る。Tool実行量は活動量として扱い、量だけをboredomにしない。受け身のやり取りが続くだけではangerを作らない。angerは、現在のEventとContextから価値・境界・意図への具体的な妨害をAgent Coreが評価できる場合だけ返す。ProcessStateは受け身を根拠にangerを作らず、Agent Core promptはこの所有範囲を明記し、同じ感情・対象・原因を重複して返さない。
- AttentionCandidateはsource、kind、targetKind、targetLabel、label、reason、scoreを持つ。感情由来の候補は、作動集合のactiveなEpisodeから作る。Desire SelectorはcurrentConcernを完全なベクトル、concern候補を順位情報として扱い、二重に重み付けしない。
- expressionPolicyは、現在のEventと対象が一致する作動集合の感情を使い、対象外の感情は残響として扱う。対象一致の主感情がある場合も対象外の残響を落とさず、直接の行動指示にせず語調の漏れとして残す。社会性の抑制がActionに働く場合と及ばない場合をguidanceで区別し、Self / Relationshipの境界を変えない。
- relationshipKnowledgeがlimitedのとき、内部のEmotionEpisodeは変更せず、expressionPolicyの強度をlowにし、強い感情を表に出す表現を抑える。knownのときは関係継続のguidanceを足す。関係知識の判定には既存のPersonBasicKnowledgeとPersonKnowingProfileを使い、新しいfieldを追加しない。
- 対象が確定できないEventでは、感情を現在の対象に直接結び付けず、語調の残響として扱う。activity / future / situationのtargetLabelは、現在のactive Concern focus、選択したDesire focus、ProcessStateのlastIntentionと照合する。
- Idle / Peer Gateの感情viewは、残響の元のtargetLabelを渡さない。
- Agent Coreを通らないinactiveな返信先・peer容量超過のcommitでは、Event時間に合わせてEmotionEpisodeを減衰する。Gateがignoreした観察、重複、未許可のEventはAgentの経験Eventに含めず、Event時間を進めない。
- 未来の接近は、次のScheduled Taskが現在のEventから24時間以内にある場合に`futureProximity.approaching=true`として扱う。この時だけ、activeな`future`対象Episodeは減衰を保留する。`futureProximity`はAgent Core promptとDesire Selectorの入力にも含め、未来の予定を現在の感情・Desireの判断材料にできるようにする。Event間で自律的に強度を増やさず、未解消原因はEventの再appraisal、Concern Review、Reflectionで扱い、反復はProcessStateで扱う。
- EmotionEpisodeのtargetIdは、self、event、現在のEventのsubject、active Concern、Relationship subjectが解決できる場合に付ける。activity、future、situationは対応する永続IDがない間labelを使う。
- EmotionResolutionはtargetIdがあるEpisodeではIDを優先する。Eventを対象にしたEpisodeは解消側にEvent IDがないためlabelで照合する。Concernを閉じるとき、そのConcernを対象にしたactive Episodeをresidualへ移す。
- subject対象のEmotionResolutionは、現在のEventのsubjectを最優先し、別の既知Relationship subjectへ向く場合は、Runtimeが保持するperson_basic_knowledge.callNameとcanonical IDのaliasで解決する。aliasはAgent Coreへ渡さず、未知のlabelからIDを推測しない。
- Agent Coreの`selfChange`と`substrate`はToolで取得する。AgentCoreInput、ContextBuilder、Context loaderに直接入力を持たせない。Desire SelectorとAttentionCandidateには、最新のSelfChangeとsubstrateの連続性・知識境界をID-freeの`metacognition` viewとして渡す。このviewはAgent Coreのpromptへは入れない。
- Relationship Reflectorの更新はReflection inputの`stateChanges`へ`relationships`として記録し、SelfChangeの判断入力にする。SelfChangeの監査recordも、self / concernsに加えてrelationships（subjectId付き）を保存する。
- Scheduler由来のinternal / system Eventは、Agent Coreのmodel observationへ`targetKind`だけを残し、transport ID・receipt・監査metadataを渡さない。これによりidle、concern-formation、concern-due、prediction-g3-result、scheduled-taskのskill routingとidleのrespond必須判定を成立させる。SelfChange Reflectorはsubstrateを参照でき、`substrate_get`で詳細を確認できる。
- Agent CoreのRelationship / ConcernはTool取得を基本とする。現在のEventの相手とownerのRelationshipを対象にし、第三者を全件promptへ常時投入しない。評価やActionの対象がRelationship / Concernに関わる場合は、関連Toolで現在の事実を確認する。
- Relationship ToolはAgent CoreのRuntime-bound subject（現在のEvent、idle再開、peer initiationの相手）を使う。actorが不明なときにowner userへfallbackせず、対象が解決できなければRelationshipなしを返す。
- AttentionCandidateは、Memory・履歴、Selfの境界、現在の相手への否定的な感情から作るRelationship修復候補も扱う。Memory候補は内容を複写せず、Desire Selectorが従来どおりMemory本体を直接参照する経路を残す。
- Event後のConcern ReviewとConcern作成は、Event反映後のEmotionEpisode snapshotを入力にする。Experience Integrationのpending再試行でも同じsnapshotを復元する。ReflectionのConcern更新もReflection開始時点のEmotionEpisode snapshotを使い、retryでは同じsnapshotを保持する。
- Concernのupdate生成も、Reflectorが見たEmotionEpisode snapshotを補助根拠にできる。post-eventでConcernをcloseした後の後継Concern作成は、close後のresidual状態を入力にする。Reflectionのdeactivate後の後継Concern作成は、Reflection開始時点のsnapshotを使う。
- Concern作成のContext取得、policy選択、focus生成、探索候補、記事seed、保存は[Concern作成の詳細設計](../../detailed-design/concern-creation.md)を参照する。

## 実装時に決めること

設計上の決定を変えず、次の実装詳細は実装時に決める。

1. AttentionCandidateのscore計算式、件数上限、label照合の方法。感情の作動集合は最大5件とする。
2. expressionPolicyの抑制成功・失敗と残響の漏れを、guidance以外の監査fieldとしても記録するか。
3. Runtimeが減衰・解消する全Episodeの更新の競合とindex。
4. `R_t`をどの既存信号からどう集約するか。`M_t`を監査用に保存するか、入力から都度作るか。
5. 感情からConcernへ反映する具体的な条件。反復回数、強度、Experience Integration、Concern Review、Reflectionのどれを必須にするか。
6. activity、future、situationのcanonical IDのsourceと、既存EpisodeのtargetId移行。
7. 実現不能なDesireを依頼、代替案、保留へ変換する具体的なAction表現と、未充足のDesireをどの感情として残すか。
8. 感情の半減期、残響率、維持の閾値、Event時間と未来情報の取扱い。既存の時間プロファイルをどこまで維持するか。
9. Attention、Concern、Relationship、感情、表れ方の統合を確認するテストと評価scenario。対象ごとの差、抑制の成功・失敗、Event間の遷移を含める。
