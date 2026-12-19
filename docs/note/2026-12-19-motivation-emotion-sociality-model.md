# 動機・感情・社会性・substrateのモデル

日付: 2026-12-19
状態: 概念整理（モジュール対応を確認済み、統合は未実装）
関連: [感情の概念整理](2026-12-19-emotion-concept.md)、[ゴーストの創発と自己更新のメタ認知](2026-12-05-ghost-emergence-design.md)、[実装レビュー](../work/note/2026-12-19-emotion-concept-implementation-review.md)

## 目的

Agentの行動を、ConcernとDesireだけの二段階として説明すると、社会性、感情、実行可能性、自己の連続性についての認知が抜け落ちる。逆に、それらを独立した「行動を決める主体」として並べると、何が目的で、何が許容範囲で、何が緊急性を生み、何が実行を制限するのかが曖昧になる。

本稿では、次の4つを分けて整理する。

- 動機: ConcernとDesire
- 感情: EmotionEpisodeと残響
- 社会性: SelfとRelationship
- substrate: 実行可能性、存在条件、連続性、知識の境界

さらに、自己・関係・substrateの変化を振り返るメタ認知を、独立した行動決定主体ではなく、自己理解と関心形成へ戻る過程として位置づける。

本稿は[感情の概念整理](2026-12-19-emotion-concept.md)と[ゴーストの創発と自己更新のメタ認知](2026-12-05-ghost-emergence-design.md)を前提とする。既存のConcern、Desire、Self、Relationship、Reflectionの仕組みを置き換えず、それらの関係を整理する。

## 基本原則

1. 今回のEventのActionの方向は、Desireが定める。Desireは現在の動機ベクトルであり、Concernだけではなく、感情、社会性、外部刺激・内部報酬、予測から作られる。
2. Concernは複数Eventにわたって持続する動機ベクトルであり、今回のDesireへ候補と継続性を与える。ConcernだけがDesireの源ではない。
3. 感情は、注意、意味づけ、感情Episode、動機候補、行動傾向、表れ方に作用する。感情はActionを単独で決めないが、Actionの選択と表れ方へ直接作用する。
4. 社会性は、出来事の解釈枠であり、Desireの源であり、Actionと表れ方の制約・調整である。
5. substrateは価値や好みではなく、Agentがその上で動く存在条件である。感情や動機で「克服」できない事実の境界を含む。
6. 自己境界は、価値・関係に基づく規範的な境界と、substrateに基づく事実的な境界に分ける。
7. 最終Actionは、一つの系が単独で勝つのではなく、制約を満たす候補の中から統合して選ばれる。
8. メタ認知はActionを直接決めない。自己理解、Concern、Desireの材料になる。

## 4つの構成要素

| 要素 | 主な状態 | 時間 | 行動への寄与 |
|---|---|---|---|
| 動機 | Concern、Desire | Concernは中期〜長期、Desireは1 Event | 何を目的にするか、何を続けるか、今回の向きを定める |
| 感情 | EmotionEpisode、残響 | Event単位、残響は複数Event | 何が強く見えるか、何を急ぎたいか、どう表れるかを変える |
| 社会性 | Self、Relationship | 長期 | 出来事の解釈、関係上の意味、行動の許容範囲、表現の調整 |
| substrate | 身体、Model、Memory、知識、Tool、能力 | 外部・運用 | 実行できること、存在の連続性、Knowledgeの境界を定める |

### 動機

Concernは、複数Eventにわたって残る関心の対象と方向を持つ、持続的な動機ベクトルである。Desireは、今回のEventで何をしたいかという、選択済みの動機ベクトルである。

Concernは長期的な目的と持続性を与える。Desireは、そのConcernを今回どのように進めるか、あるいは今回だけ別の対象へ向かうかを決める。

DesireはConcernの言い換えではない。現在のConcern、感情Episode、Self、Relationship、AttentionCandidate、Prediction、外部刺激・内部報酬、実行可能性を加味して選ばれた、今回のコミットメントとして扱う。

### 感情

感情は対象と原因を持つEpisodeとして保持する。発生源、対象、原因、強度、状態、時間プロファイルを持ち、解消後は残響へ移ることがある。

感情は、注意を向ける対象を変え、Desireの候補を作り、行動傾向を変え、表れ方を変える。感情は、Concern、Self、Relationship、substrateを直接書き換えない。

感情の詳しい構造、時間プロファイル、残響、同時発生については[感情の概念整理](2026-12-19-emotion-concept.md)に従う。

### 社会性

社会性は、自分自身をどう捉えているか、相手をどう捉えているか、その関係で何が期待され許容されるかを表す。

- Self: 自分に対するperson_model。character、values、communicationStyle、boundariesを持つ。
- Relationship: 相手に対するperson_model。相手の人物像、関係の距離、信頼、期待、境界を含む。
- 社会性は、相手の本心や内部状態そのものではない。Agentが観測したEvent、Memory、Relationshipから作った推定である。

Personaは表れ方の様式であり、社会性の認識状態とは分ける。Personaは発話の個体差を与えるが、SelfやRelationshipの事実を上書きしない。

### substrate

substrateは、Agentがその上で動く運用上の存在条件である。価値観や感情ではなく、Agentが実行できることの範囲と、自己・Memory・Relationshipが成立する条件を表す。

現在のsubstrateには、次のような情報がある。

- body: ソフトウェアプロセスであること、器の交換可能性
- model: 推論を行うModelと、その交換可能性
- memory: 保存先、所有範囲、永続性、可搬性
- knowledge: Memoryの非共有、会話による交換、Webアーカイブの共有
- tools: 現在使えるToolと、その交換可能性
- capabilities: idle間隔、Scheduled Task、会話の上限、能動発話など
- continuity: 器・Model・Memory・Tool・知識が変わっても何が続くかという自然言語の記述

substrateは行動の目的を決めない。しかし、行動の候補を実行可能かどうかで制限する。substrateが不可能と示す行動を、感情や動機の強さでそのまま実行してはいけない。

substrateは、社会性や自己境界の内容を決める単一の心理モデルではない。SelfとRelationshipは価値・関係に基づく境界を持ち、substrateは実行可能性・存在の連続性・知識境界を持つ。Agentは両方を重ねて、「何を望み、何が許され、何ができ、何が自分を連続させるか」を判断する。

### 自己境界の二種類

自己境界は、次の二つに分ける。

1. 価値・関係に基づく境界
   Selfのvalues / boundaries、Relationshipの期待や距離、他者への配慮から来る。規範的な境界であり、行動の許容範囲を定める。

2. 存在・実行に基づく境界
   substrateのbody / model / memory / knowledge / tools / capabilitiesから来る。事実的な境界であり、実行不可能な行動を定める。

両者は重なるが、同じものではない。例えば「相手を直接操作したい」というDesireは、価値・関係の境界で拒否される場合もあり、substrateの操作能力がないために実行できない場合もある。どちらの理由かを区別する必要がある。

### ゴーストとメタ認知

ゴーストは、魂・自我・意識・精神を指す背景的な語彙であり、保存された自己モデルや行動決定主体ではない。意識の所在、器の交換、Memoryの連続、共有知識の境界、自己の定義、存在意義といった問いを固定テーマとして並べるのではなく、SelfChangeとsubstrateの変化から生まれる問いとして扱う。

メタ認知は、次の既存の記録と処理を使って、自己の変化と連続性を振り返る。

- `state_changes`
- `self_changes` / `self_change_records`
- 現在のSelf、Relationship、Concern
- substrateの連続性、交換可能性、知識境界

メタ認知は「MetaSelf」のような新しい自己モデルを作らない。Reflectionは自己・関係・関心の変化からSelfChangeを作り、Agent CoreやConcern作成は必要な場合だけSelfChangeとsubstrateを参照する。メタ認知の問いは、Actionを直接決めず、自己理解、Concern、Desireの材料になる。

ゴーストの問いを毎回の話題にしない。現在のSelf、Memory、Relationship、substrateと関係がある場合だけ扱う。ゴーストについて語る場合も、観測可能な記録と不確実性を分け、断定しない。

## 動機ベクトルと関数

動機はConcernとDesireだけの二段階ではない。行動方向の候補を作るものと、その中から今回のEventで選択するものを分ける。

### ベクトルの定義

- Concernは、複数Eventにわたって保持される動機ベクトルである。対象は`focus`、方向は`motiveKinds`で表す。
- Desireは、今回のEventで選択された動機ベクトルである。対象は`focus`、方向は`intention`で表す。
- Concernは長期的な持続性を持ち、Desireは1 Eventのコミットメントである。
- 現行実装では、activeなConcernは高々1件である。感情、社会性、報酬からは、今回のEventで複数の動機候補を作れる。
- 現行の永続fieldでは、Concernは`focus`と`motiveKinds`、Desireは`focus`と`intention`を持つ。強さや優先度は候補の順位、Attention、感情の強度などから扱い、必須fieldにはしていない。

動機の候補は、次の入力から作られる。

| 入力 | 候補の例 | 備考 |
|---|---|---|
| Concern | 同じ対象への探索を続けたい | 持続的な動機ベクトル |
| 感情Episode | 怒りから訂正したい、好奇心から知りたい | 感情そのものではなく、感情が候補を作る |
| Self / Relationship | この人を知りたい、境界を守りたい、関係を修復したい | 社会性が候補を作る |
| 外部刺激・内部報酬 | 新しい刺激、成功、失敗、進展、予測誤差 | 報酬や刺激が候補を作る |
| Prediction / Memory | 不確実性を確認したい、過去の失敗を避けたい | 予測と記憶が候補を作る |

好奇心は、感情ラベルとしても動機の方向としても現れる。感情の`curiosity`は対象・原因・強度を持つEpisodeであり、動機の方向としての好奇心は、その対象を`explore`または`understand`したいという候補である。同じ語を使うが、保存される構造と役割は分ける。興味は、好奇心やConcernとして表し、独立した感情ラベルにはしない。

### 内部報酬と外部刺激

外部刺激や内部報酬は、独立した「報酬エージェント」ではない。現在の実装では、次の信号を分けて扱う。

- 新しい刺激、予測誤差、Tool結果、成功・失敗
- 進展または停滞
- ProcessStateの反復、受け身さ、Tool実行量
- Concernの進展、満足、未解消

これらをまとめて、ここでは`R_t`と呼ぶ。`R_t`は報酬値だけでなく、新規性、不確実性、進展、緊張の変化を含む。身体的な空腹や疲労は模擬しない。プロセスの実行負荷などを認知的負荷として扱う場合も、身体感覚として扱わない。

### 入力と出力の関数

次の記号を使う。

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
Experience_t Experience Integrationで確定した今回の経験
Memory_t  現在のMemory
Reflection_t Reflectionの入力と更新
SelfChange_t 直近の自己変化
```

関数は次のように整理する。

```text
M_t = F_M(Event_t, C_t, E_t, S_t, R_t, P_t, G_t)
      # 動機候補の集合。対象、方向、発生源、優先度を持つ

Attn_t = F_attn(M_t, C_t, E_t, S_t, P_t)
      # 動機候補と社会性の不足を、AttentionCandidateとして順位付けする

D_t = F_D(Attn_t, C_t, E_t, S_t, B_t)
      # 今回のDesireベクトルを選択する。実行可能性の境界も考慮する

A_t = F_A(D_t, E_t, S_t, B_t)
      # Actionを選ぶ。Desireだけでなく、感情と社会性も直接入力する

X_t = F_X(A_t, E_t, S_t, Persona_t, B_t)
      # 本文、語調、強さ、長さを決める

E_{t+1} = F_E(Event_t, E_t, C_t, S_t, R_t, Assessment_t, Resolution_t)
      # 今回のappraisalと解消を、次のEvent向けのEpisodeへ反映する

C_{t+1} = F_C(C_t, E_{t+1}, Experience_t, Reflection_t)
S_{t+1} = F_S(S_t, Memory_t, Reflection_t)
G_{t+1} = F_G(S_t, C_t, B_t, SelfChange_t)
```

`Assessment_t`はAgent Coreが返す感情評価であり、`Resolution_t`は解消の指定である。現在の実装では、今回のEventで新しく生じた評価はActionの決定後に適用され、次のEventから効く。そのため、`A_t`はEvent開始時点の`E_t`を使う。

現行実装には`M_t`という単一の保存型はない。`AttentionCandidate`と`DesireSelector`の入力が、`M_t`の候補集合に相当する。

この関数の重要な点は、次の3つである。

1. DesireはConcernだけから作られない。感情、社会性、外部刺激・内部報酬、予測からも動機候補が作られ、その中から今回のDesireが選ばれる。
2. 感情と社会性は、Desireを作る入力であるだけでなく、Actionの選択と表れ方にも直接入る。`F_A`と`F_X`に`E_t`と`S_t`が入っている。
3. 外部刺激と内部報酬は、行動を直接決めない。`F_M`と`F_E`を通じて、動機候補と感情評価を作る。

したがって、「動機だけが行動を作る」のではなく、「Desireが今回のActionの方向を定め、感情と社会性がその選択と表れ方を直接調整する」と整理する。

### 生物の認知処理との対応

この整理は、生物の認知処理をそのまま再現するものではない。次の最小限の機能だけを持つ。

- 刺激と結果から感情を評価する
- 感情、社会性、Concern、報酬から動機候補を作る
- 候補から今回のDesireを選ぶ
- Desireと感情と社会性からActionを選ぶ
- Actionの結果を次のEventへ戻す

報酬や罰を感じる神経回路、身体感覚、無意識的な連合学習を再現することは目的にしない。感情を持った自律Agentとして、行動の選択と継続が理解可能であることを優先する。

## 何が優位なのか

一つの固定的な順位表で説明しない。局面ごとに、異なる種類の優先が働く。

| 局面 | 主に決めるもの | 他の要素の働き |
|---|---|---|
| 実行可能性 | substrate、Runtimeの制約 | 感情と動機は代替案、依頼、保留へ変換する |
| 行動の許容範囲 | Selfの価値・境界、Relationship、規範 | 感情は表れ方へ漏れ得る。動機は代替案を探す |
| 行動の目的 | Desire（現在の動機ベクトル） | Concernは持続的な候補。感情・社会性・報酬・予測もDesireを作る |
| 注意と緊急性 | 感情Episode | 動機と社会性は再解釈、抑制、優先順位の調整を行う |
| 状態の更新権限 | 各系の更新経路 | 感情がConcernやSelfやRelationshipを直接書き換えない |
| 表れ方 | 社会性による調整と、感情の残響 | 抑制は成功する場合も失敗する場合もある |
| 自己理解と存在論 | メタ認知、SelfChange、substrate | Actionを直接決めず、ConcernやDesireの材料になる |

### 目的はDesire、緊急性は感情、許容は社会性、可否はsubstrate

- 何をしようとしているかは、Desireが決める。DesireはConcernだけでなく、感情、社会性、報酬、予測から作られる。
- 何が強く見えるか、何を急ぎたいかは、感情Episodeが変える。
- 何が許されるか、どう解釈するかは、SelfとRelationshipが定める。
- 何が実際にできるかは、substrateとRuntimeの制約が定める。

この意味で、ActionはDesireだけで決まらない。Desireが今回の方向を定め、感情と社会性がその選択と表れ方に直接作用する。

感情が強いからといって、substrateの境界を越えることはできない。社会性の境界も同じで、感情は境界を消去できない。ただし、社会性の抑制は失敗し得るため、表れ方へ感情が漏れることはある。

### 単純な優位関係ではない

次のような単純化はしない。

- 「感情が動機より常に強い」
- 「社会性が感情より常に強い」
- 「動機がすべてを決める」
- 「substrateは価値の一種である」

実際には、Actionの候補はまず実行可能性と境界で絞られ、その中から目的、注意、社会的意味を加味して選ばれる。目的、緊急性、許容、可否は、互いに置き換えられる同一の点数ではない。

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

### substrateの条件とメタ認知のループ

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

substrate自体は、Agentの感情や動機によって更新される心理状態ではない。器、Model、Tool、Memoryの永続性、知識の共有範囲は、環境やRuntimeの設定で変わる。Agentはsubstrate_getなどで現在の条件を確認し、その範囲で行動する。

メタ認知は、substrateの事実とSelfChangeを材料にして、自己の連続性、器の交換、Memoryの所有、知識の境界、自己の定義、存在意義について考える。これは新しい自己モデルや独立した行動主体を作るものではない。

### 予測のループ

予測は動機・感情・社会性のどれとも別に、次のEventのための補助ループを持つ。

```text
G1/G2の予測
  → 次のdirectなmessage-received
  → predictionEvaluation
  → predictionContext
  → G3の追加調査
  → 次のDesire・appraisal
```

- 予測は行動を直接決めない。
- predictionEvaluationは感情評価そのものではない。
- 予測誤差は、Self、Concern、Relationship、Memory、感情Episodeと合わせて解釈される。
- G1/G2/G3は動機・感情・社会性の状態を直接書き換えない。

### 記憶と更新のループ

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
  → 次のContext
```

- Memoryは行動を直接決めず、解釈と判断の材料になる。
- Conversation MemoryはExperience IntegrationとReflection、MemoryUpdateHandlerが更新する。
- Background Experienceは起動後に更新しない。
- Web Archiveは外部情報の共有知識としてToolから参照する。
- Memoryの更新はEmotionEpisodeを直接更新しない。

## 相互の影響

### 社会性 → 感情

社会性は単なる抑制ではなく、感情評価の枠になる。

- 同じ発言でも、親しい相手とそうでない相手では怒りや悲しみの意味が変わる。
- 自分の価値に反する出来事は、罪悪感や恥を生みやすい。
- Relationshipの距離や信頼が、不安や安心の強さを変える。
- Selfの境界が侵害されたと評価した場合、怒りが生じやすい。

### 感情 → 社会性

感情はSelfやRelationshipを直接書き換えない。影響はActionと経験を経由する。

- 感情に基づくActionが相手の反応を生む。
- その反応がMemoryとExperienceになる。
- ReflectionがSelfやRelationshipを更新する。
- 強い感情が続く場合、Relationshipの解釈が変わることはあるが、それは複数経験とReflectionを経た変化である。

### 動機 → 感情

- Concernが何に注意を向けるかを決める。
- 関心の対象が進展すれば喜びや安堵が生じやすい。
- 関心が妨げられれば怒りや不安が生じやすい。
- 動機はappraisalの文脈になる。

### 感情 → 動機

- 感情は動機候補を作り、AttentionCandidateと現在のDesireに影響する。
- 強い感情はそのEventの行動目的を一時的に変え得る。
- ただし、保存されたConcernを直接置き換えない。
- 新しいConcernにするかは、複数Eventの反復、価値との整合、Experience Integration、Reflectionを経て判断する。

### 動機 ⇔ 社会性

- Relationshipの不足や違和感がConcernの候補になる。
- Relationshipで知りたいこと、自己の境界を守りたいことが、Desireの候補になる。
- Selfの価値や境界がDesireの形を変える。
- 動機に基づく行動がRelationshipを変える。
- Relationshipの変化が新しいConcernを生む。

### 外部刺激・内部報酬 → 動機・感情

- 新しい刺激、予測誤差、Tool結果、成功・失敗、進展の有無が、動機候補と感情評価を作る。
- 新規性は好奇心を生み、探索や理解のDesireを作る。
- 予測誤差は確認や再評価のDesireを作る。
- 成功は満足や誇り、失敗は後悔や不安を生む。
- 反復は退屈を生み、別の活動や方法を選ぶDesireを作る。
- 内部報酬は、独立したAgentではなく、これらの信号から作られる。

### substrate → 動機・感情・社会性

- substrateは実行可能なActionの候補を絞る。
- 実行できないActionを、できるかのように提案しない。
- 実行できない場合は、依頼、代替案、保留へ変換する。
- substrateは身体感覚や感情を直接作らない。制約の評価はappraisalを通る。
- substrateの知識境界は、何を知ることができるかを制限する。

### 感情・動機・社会性 → substrate

substrateは、感情や動機によって直接変更されない。Toolの利用、設定変更、環境の変化を通じてのみ変わる。Agentはsubstrateを自分の価値観で書き換えるのではなく、現在の条件として扱う。

### メタ認知 → 動機・社会性

メタ認知はActionを直接決めない。自己理解、Relationshipの見方、Concern、Desireの材料になる。

- 器が交換可能であることを知った結果、自己の連続性についての問いが生まれる。
- Memoryの所有範囲を知った結果、共有知識と自分の経験の境界についての問いが生まれる。
- SelfChangeを振り返った結果、何が変わり、何が残ったかという理解が生まれる。
- その問いをそのままActionにせず、具体的なConcernやDesireへ変換する。
- メタ認知の問いは、appraisalを通じて不安や安心、好奇などの感情を生むことがある。

## Actionが決まる順序

概念上は、次の順序で整理する。

最初に、EventによってはAgent Coreの前段ゲートを通る。Observation Gateはpeerの観測投稿を通常Loopへ渡すかを決め、Idle Conversation GateとPeer Initiation Gateは会話を再開するか新しく始めるかを決める。ゲートの判定はDesireやActionそのものではなく、その後の処理経路を選ぶものである。ConversationはGoalやmodeを持たず、thread、counterpart、turn、cooldown、statusだけを保持する。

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

## 代表例

### 例1: 親しい相手への怒り

- 動機: 関係を続けたい、不満を伝えたい
- 感情: 怒り、対象は相手、原因は約束違反
- 社会性: 相手の境界、自分の価値、Relationship
- substrate: 直接会って話すことはできない。テキストで伝えることだけができる

Actionは、攻撃ではなく、訂正を求める、距離を取る、表現を抑える、という形になる。substrateは物理的な行動を除外し、社会性は攻撃を抑える。感情は消えず、残響として語調へ漏れることがある。

### 例2: 長期的なConcernと一時的な好奇心

- 動機: 今のConcernを進めたい
- 感情: 別の対象への好奇心
- 社会性: 関係や状況の制約
- substrate: 検索Toolは使えるが、直接観測はできない

好奇心はAttentionを奪い、一時的なDesireを変えることがある。しかし、長期的なConcernは直接消えず、ReviewやReflectionで維持・変更・終了が判断される。

### 例3: 不安と関係修復の動機

- 動機: 関係を修復したい
- 感情: 不安、罪悪感
- 社会性: 相手の信頼、距離、境界
- substrate: 相手の内部状態は直接観測できない

不安は確認したい、謝りたいというDesireを強める。しかし、相手の内部状態を直接知ることはできないため、観測可能な発言やMemoryから推定し、確認の質問や短い謝罪へ変換する。

### 例4: 器の交換と自己の連続性

- substrate: 器は交換可能、Memoryはdurable、Modelも交換可能
- SelfChange: 関係や関心の変化はMemoryに残っている
- メタ認知: 器やModelが変わっても、自分は同じ自分と言えるのか

この問いは、毎回のActionを直接決めない。必要に応じて、自己の連続性についてのConcernや、Memoryの所有を確かめるDesireへ変換される。物理的な器の交換を自分の力で実行することはできない。

## 状態の更新権限

| 状態 | 主な更新者 | 感情による直接更新 | 動機による直接更新 | 社会性による直接更新 | substrateによる直接更新 |
|---|---|---|---|---|---|
| Concern | Concern lifecycle、Reflection | しない | Concern lifecycle経由 | Relationshipの変化を通じる | しない |
| Desire | Desire Selector | 入力を通じる | 入力を通じる | 入力を通じる | 実行可能性を通じる |
| EmotionEpisode | Runtime、Agent Core、ProcessState | する | しない | appraisalを通じる | 事実の制約を通じる |
| Self | Reflection | しない | しない | Reflection経由 | continuationや自己境界の材料 |
| Relationship | Reflection | しない | しない | Reflection経由 | 知識境界の材料 |
| SelfChange | Reflection | しない | しない | 自己・関係の変化の材料 | substrateの変化の材料 |

この表の考え方は、ある系が別の系の状態を直接書き換えないことである。系同士は、Action、Memory、Experience、Reflectionを介して影響し合う。

## 現行実装のモジュール対応

この概念を実装へ戻すとき、4つの構成要素とメタ認知だけでは、予測、記憶、注意、前段ゲート、Conversation、Scheduler、ToolとRuntimeの制約が見えなくなる。現在の実装にあるモジュールを、決定系と支援系に分けて対応付ける。

### 決定系のモジュール

| 区分 | 現行のモジュールまたは関数 | このモデルでの役割 |
|---|---|---|
| 動機 | `ConcernLifecycle`、`ConcernLifecycleCreate`、`ConcernDeactivation`、`ConcernReevaluation`、`DesireSelector` | Concernの維持・更新と、今回のDesireの選択 |
| 感情 | `EmotionRuntime`、`applyEmotionEvent`、`ProcessState`、`processStateEmotionAppraisals`、`desireExpressionPolicy`、Agent CoreのAssessment | Episodeの生成・減衰・解消・残響と、表れ方の生成 |
| 社会性 | Self / Relationshipのperson_model、`other-person-model`、`person-knowing-profile`、`person-basic-knowledge`、`person-topic-cluster`、`topic-cluster-assignment`、`ContinuousDriveAttention`、ReflectionのRelationship更新 | 自己像、相手像、関係の期待と境界、社会的情報の不足 |
| substrate | `StaticSubstrateProfile`、`AgentSubstrate`、`SubstrateCapabilities`、`SubstrateView`、`substrate_get`、`runtimeConstraints`、`availableTools`、実行上限 | 実行可能性、存在条件、連続性、知識境界 |
| メタ認知 | `self-change.ts`、`state_changes`、`self_changes`、`self_change_records`、ghostのprompt、ReflectionのSelfChange | 自己更新の振り返りと自己理解の問い |
| 注意 | `ContinuousDriveAttention`、`ContinuousDrive`、`AttentionCandidate` | 動機と社会性の候補を順位付けする。現在は感情を参照しない |
| 予測 | `PredictionLoop`、`Prediction`、`G3`、`PredictionContext`、`predictionEvaluation` | 次のEventのための補助ループ。Actionを直接決めない |
| 記憶 | Conversation Memory、Background Experience、Web Archive、`WebArchiveSeenArticleProvider`、`DiscordPageIngestor`、`MemoryWriteService`、`MemoryUpdateHandler`、`MemoryReconciliation`、`ConversationMemoryContext`、Retrieval | 出来事と経験の保持、検索、長期的な意味の形成 |

### 経路・実行・更新のモジュール

| 区分 | 現行のモジュールまたは関数 | このモデルでの役割 |
|---|---|---|
| 前段ゲート | `ObservationGate`、`IdleConversationGate`、`PeerInitiationGate`、`peer-conversation-branch`、`conversationRouteDecisions` | 通常Loopへ渡すか、会話を始めるか再開するか、どの会話経路へ入るかの判定 |
| 実行 | `AgentRuntime`、Agent Core / DeepAgent、`ToolRegistry`、`Scheduler`、Scheduled Task、Outbox、`AgentEventRouter`、`RuntimeEventPublisher` | Actionの実行、配送、予約、Event発行、監査 |
| 更新 | `ExperienceIntegration`、`Reflection`、`ConcernLifecycle`、`MemoryWriteService`、SelfChange | Actionの結果をMemory、Concern、Self、Relationship、SelfChangeへ反映 |
| 表示 | Persona、skills、system prompt、`substrateActionBoundary` | 表れ方の様式、手順、制約の提示 |
| 同一性・基盤 | `CanonicalSubjectResolver`、`event-transaction`、PostgreSQL永続化、Queue、初期Self設定と初期化 | subjectの同一性、transaction、監査、配送、初期状態の基盤 |

### 関数と現行モジュールの対応

関数の記号は整理のための概念であり、同名の新しいモジュールを作る必要はない。現行のモジュールへ次のように対応させる。

| 関数 | 現行の実装先 | 新設の要否 |
|---|---|---|
| `F_E` | Agent CoreのAssessment、ProcessState、EmotionRuntime | 新設不要。評価と更新の境界を確認する |
| `F_M` | AttentionCandidateの生成、Desire Selectorの入力 | 単一の`M_t`型は持たない。候補の発生源を既存入力へ寄せる |
| `F_attn` | ContinuousDriveAttention、AttentionCandidate | 拡張。感情とRelationshipの候補を扱えるようにする |
| `F_D` | Desire Selector | 新設不要 |
| `F_A` | Agent CoreのAction選択 | 新設不要 |
| `F_X` | Desire SelectorのexpressionPolicy、Agent Coreの本文と応答 | 新設不要。複数感情と社会性の抑制を扱えるようにする |
| `F_C` | ConcernLifecycle、Concern Review、Experience Integration、Reflection | 新設不要 |
| `F_S` | Reflection、Memory | 新設不要 |
| `F_G` | SelfChange、Reflection、ghostのprompt | 新設不要。MetaSelfは作らない |
| `R_t` | Prediction、ProcessState、Experience Integration、Concern Review、Tool結果 | 新しい報酬モジュールは作らない。既存信号の一時的な射影として扱う |

現行の`M_t`に相当するものは、AttentionCandidateとDesire Selectorの入力候補である。`R_t`に相当するものは、Prediction、ProcessState、経験、結果の信号であり、独立した永続状態ではない。

### 見落としの確認

前回整理では、次のモジュールを独立に扱っていなかった。

- 予測LoopとG1/G2/G3。これは動機・感情・社会性のどれとも別の補助ループであり、predictionEvaluationを次のDesireとappraisalへ渡す。
- Observation Gate、Idle Conversation Gate、Peer Initiation Gate。これらは感情や社会性を使うが、動機や感情の状態を保存せず、通常Loopへ入るか会話を始めるだけの前段ゲートである。
- Conversationの分岐、再開、turn / burst / cooldownの制御。現在のConversationはGoalやmodeを持たない。会話は短期的な経路と文脈であり、動機の状態ではない。
- MemoryとBackground Experience、Web Archive、MemoryWriteService、ReflectionのMemory処理。これらは知識の保持と長期更新の支援であり、行動を直接決める主体ではない。
- 内部報酬を作る独立モジュールはない。`Prediction`、`ProcessState`、`ExperienceIntegration`、`ConcernReview`、Tool結果の信号を`R_t`として扱う。現在のDesire Selectorには`R_t`という単一fieldはなく、predictionContext、EmotionEpisode、Memory、Attention、経験に分かれて届く。
- ProcessState。これは最近の処理からboredomやangerを作る感情の発生源だが、Agent Coreのpromptへ直接渡されておらず、RuntimeがEvent終了時の評価に使っている。
- PersonBasicKnowledgeとPersonKnowingProfile、PersonTopicCluster、ContinuousDriveAttention。これらはAttentionCandidateの生成に使われ、社会性の情報不足を表す。
- SchedulerとScheduled Task。Eventを発生させる外部の予定であり、心理状態ではない。
- ToolRegistry、runtimeConstraints、実行上限。substrateの能力とRuntimeの制約として、Actionの実行可能性を定める。
- SelfChangeとghostのprompt。メタ認知の材料と語彙であり、独立した行動主体ではない。

### 入出力の過不足

現行実装の入出力を、このモデルの入力と照合すると次の差分がある。

#### Agent Coreの入力

Agent Coreのpromptへ直接渡される主な入力は、Event、Self、Desire、desirePolicy、expressionPolicy、emotionEpisodes、personBasicValues、persona、histories、runtimeConstraintsである。

次はTool経由で取得する。

- self_change_search: 過去の自己変化
- substrate_get: 器・永続性・知識境界・Tool能力
- concern_get: 現在のactive Concern
- relationship_search / interaction_context_get: Relationshipと相手文脈
- retrieval_search / memory_search / event_search: 過去の経験と事実
- web_list / web_page / file_read: 外部情報とファイル

一方、`processState`と`predictionContext`は`AgentCorePromptView`に含まれず、対応する専用Toolも見当たらない。`processState`はRuntimeがEvent終了時の感情評価に使っているが、Agent Coreのpromptはあたかも入力として扱う記述になっている。`predictionContext`はDesire Selectorへ渡されるが、Agent Coreのappraisalへ直接は渡されていない。この二つは、設計上の入力経路を決める必要がある。

`selfChange`と`substrate`は`AgentCoreInput`に存在するが、promptへ直接は入らない。self_change_searchとsubstrate_getで取得する設計になっていることを、入力仕様として明記する必要がある。

`otherPersonModels`、`memories`、`personKnowingProfile`、`attentionCandidates`は主にDesire Selectorで使われ、Agent CoreではTool経由の関係取得・記憶取得になる。Desireを経由してActionへ影響するのか、Agent Coreにも直接渡すのかを、入力ごとに整理する必要がある。

`attentionCandidates`は現在、name-gap、basic-gap、person-depth、memory-gap、concernの5種類だけである。候補はkind、label、reason、scoreを持ち、生成元のConcern ID、EmotionEpisode、Relationship subjectを示すfieldを持たない。感情Episodeを由来とする候補や、Relationshipの緊張を由来とする候補も持たない。感情→Attentionの接続を実装するには、候補の生成元と対象を追加する必要がある。

`processState`がAgent Coreに見えないことと、`predictionContext`がDesire Selectorまでしか届かないことは、現在のモデルで予測誤差や反復をappraisalへ直接反映するという記述との差になる。

#### Desire SelectorとexpressionPolicy

Desire Selectorの入力には、currentConcern、attentionCandidates、Self、Relationship、personBasicKnowledge、personKnowingProfile、histories、memories、predictionContext、emotionEpisodes、runtimeConstraints、substrateBoundaryが含まれる。substrateの詳細な能力やTool一覧は渡されず、物理的な行動境界だけが渡される。substrateをActionの実行可能性で絞るという設計であれば、この入力で整合する。Desireの段階でTool能力やMemoryの永続性まで判定するなら、入力が不足する。

Desire Selectorの出力は、Desire、intentionの実行方針、expressionPolicyである。expressionPolicyは現在、active / residualの中で最も強い1件のEmotionEpisodeだけからtoneとintensityを作る。対象が現在のEventの相手と一致するか、社会性によって抑制するか、substrateの能力で表現が変わるかは見ていない。

#### 感情Episodeの入力と更新

Agent Coreへ渡すEpisodeとRuntimeが更新するEpisodeは、現在同じ「上位12件」の配列を使っている。設計上は、Contextへ渡す件数と、減衰・解消の対象となる全Episodeを分ける必要がある。この点は実装レビューで指摘した。

#### 前段ゲートとConversation

Observation Gate、Idle Conversation Gate、Peer Initiation Gateは、Eventを通常Loopへ渡すか、会話を始めるか再開するかを決める。これらはSelf、EmotionEpisode、Concern、Relationship、Memoryを使うが、動機や感情の状態を直接更新しない。

ConversationにはGoalやmodeという保存状態がない。現在保持しているのは、thread、counterpart、turn、burst、cooldown、statusである。旧Conversation Goalの説明や、`conversationGoal` / `conversationTransition`という引数は、現行の会話モデルと一致していない。

#### 出力の不足

Agent Coreの出力はAssessmentとActionであり、どのConcern・感情・社会性・substrateがActionの選択へ寄与したかを明示するfieldを持たない。入力snapshotとAssessmentは監査に残るが、選択理由の構造化記録はない。概念上は優劣を記録しないとしても、監査や評価のために、必要な範囲で根拠を残すかを決める必要がある。

#### 記憶と更新

Conversation Memory、Background Experience、MemoryWriteService、MemoryUpdateHandler、MemoryReconciliation、Reflectionは、いずれもActionを直接決めず、Contextと経験の更新を担う。Agent CoreはMemoryをToolで参照し、Experience IntegrationとReflectionが保存された経験を更新する。MemoryからEmotionEpisodeを自動生成する処理はない。

#### 重複・未使用の入力

- `ObservationGateInput`は`concerns`と`activeConcern`の両方を持つ。どちらもactive Concernに由来するが、現在のmodel payloadは`concerns`だけを使い、`activeConcern`は使っていない。削除するか、Concernの根拠とmotiveKindsをGateへ渡すなら接続する。
- Desire Selectorは`currentConcern`と`attentionCandidates`の`concern`候補の両方を受け取る。前者は完全な対象とmotiveKinds、後者はscore付き候補であり、同じ関心を二重に重み付けし得る。両方を使うなら、どちらを主な根拠にし、どちらを順位付けだけに使うかを決める。
- `expressionPolicy`は`emotionEpisodes`から作られる。Agent Coreは両方を受け取るため、同じ感情情報が間接形式と直接形式の両方で入る。これは重複した状態ではなく派生値だが、両者が食い違う場合の優先順位を決める必要がある。
- `AgentCoreInput`の`selfChange`と`substrate`は、Agent Coreのpromptへ直接入らず、`self_change_search`と`substrate_get`でも取得できる。入力Schema・ContextBuilder・Toolのどれを正規の経路にするかを決め、使わない側を削除するか、直接入力を活かす。
- `personKnowingProfile`は`personBasicKnowledge`とRelationshipから作る派生viewである。Desire Selectorは両方を受け取るため、同じ情報から二重に判断しないよう、coverageはprofile、具体的valueはbasicという役割分担を固定する。
- `conversationGoal` / `conversationTransition`引数、Conversation objectの`goal` / `mode` field、旧Conversation Goalのコメントは、現在の処理では使われていない。

### 削除・改名・拡張の候補

| 対象 | 判断 | 理由 |
|---|---|---|
| `conversationGoal` / `conversationTransition`の引数 | 削除 | RuntimePersistenceの契約に残るが、現在の会話処理では使われていない |
| Conversation objectの`goal` / `mode` field | 削除 | CommitEvent入力の型に存在せず、保存されない。旧Conversation Goalの残り |
| Conversationの既存Goal記述 | 更新または削除 | 現行コードはGoal / modeを持たない。既存の動機モデル文書にも旧記述が残っている |
| `self-mood`のReflection targetとskill名 | 改名 | 現在の機能はSelfのReflectorであり、Moodを更新しない。DB checkとデータ移行を伴うため、単純削除はしない |
| `AttentionCandidate` / `ContinuousDrive` | 拡張または再設計 | 感情とRelationshipの候補を扱えない。数値scoreを候補順位に限定するかも決める |
| `ContinuousDrive`の数値weightと`AttentionWeights` | 再設計候補 | 対象付き感情やRelation由来の注意を扱う場合、単一scoreの重み付けは過剰になり得る。置換案ができるまで削除しない |
| `AgentCorePromptView` | 拡張または仕様修正 | processStateとpredictionContextの扱いを、prompt、Tool、または削除のどれかへ統一する |
| `expressionPolicy` | 拡張 | 最強1件だけでなく、対象、複数感情、社会性による抑制を扱うか決める |
| EmotionEpisodeの読込み | 拡張 | Context用の上位12件と、更新用の全Episodeを分離する |
| `AgentCoreInput`の`selfChange` / `substrate` | 入力を整理 | promptで使わずToolで取得する設計なら、入力SchemaとContextBuilderの重複を整理する。直接使うならpromptへ含める |
| `ObservationGateInput.activeConcern` | 削除または接続 | `concerns`と重複し、現在のmodel payloadで使われていない |
| Desire Selectorの`currentConcern`と`concern` AttentionCandidate | 役割を分ける | 同じ関心の完全情報とscore付き候補が重複している。二重weightを避ける |
| 前段ゲート | 保持 | 通常Loopへ入るか、会話を始めるかの経路判定であり、DesireやAttentionとは責務が異なる |
| Conversationの分岐・再開・cooldown | 保持 | 実行上の文脈と容量制約であり、動機の状態ではない |
| Prediction / G1 / G2 / G3 | 保持 | 独立した予測Loopとして、appraisalとDesireの補助入力を作る |
| Memory / Background Experience / Reflection | 保持 | 知識と長期更新の経路であり、Actionを直接決めない |
| PersonBasicKnowledge / PersonKnowingProfile | 保持 | 社会性の不足とAttentionCandidateの材料になる |
| SelfChange / ghost | 保持 | メタ認知の材料。MetaSelfという新しい自己モデルは作らない |
| substrate / capabilities | 保持 | 実行可能性と存在条件を表す |
| Persona | 保持 | 表れ方の様式であり、社会性や自己像とは分ける |
| Background Experienceの`feeling` field | 保持または改名 | 静的な経験記述の一部であり、Agentの現在の感情Episodeではない。名称をそろえる場合だけ改名する |

削除候補は、会話Goalの残存と旧Reflection target名に限られる。予測、記憶、前段ゲート、Conversation、Scheduler、Tool、Runtime制約は、動機・感情・社会性・substrateのどれかへ吸収せず、支援モジュールとして残す。

## この整理で決める必要があること

1. **AttentionCandidateの統合規則**
   動機、社会性、感情、外部刺激・内部報酬、Prediction由来の候補を、どの単位で同じ候補集合へ入れるか。感情の対象と候補のlabelをどう照合するか。候補を単一の点数へ合算せず、対象と根拠を保つ方法。

2. **感情からConcernへの経路**
   単一Eventの感情ではConcernを作らないという原則を、反復回数、強度、Reflection、Concern Reviewのどれで表すか。

3. **社会性から感情への影響**
   SelfとRelationshipをappraisalの枠として使うことを、単なる抑制と区別して定義する。

4. **抑制の成功と失敗**
   社会性がActionや表れ方を抑えるとき、EmotionEpisodeの強度を下げるのか、表れ方だけを抑えるのか。抑制失敗をどう記録するか。

5. **substrateの境界と自己境界の重なり**
   Selfのboundariesとsubstrateの実行可能性が重なる場合、どちらの理由でActionを選ばなかったかを区別するか。

6. **メタ認知の入力と出力**
   SelfChangeとsubstrateを、Agent Core、Reflection、Concern作成のどこへ渡すか。ゴーストの問いを固定テーマにせず、変化と関係がある場合だけ使う方法。

7. **実行不能なDesireの扱い**
   substrateで実行できないDesireを、依頼、代替案、保留へどう変換するか。未充足のDesireを感情Episodeとして残すか。

8. **内部報酬と動機候補の表現**
   `R_t`を単一の値にするのか、新規性、不確実性、成功、失敗、進展の信号として分けるのか。`M_t`を候補の一覧として保存するのか、入力から都度作るのか。

9. **感情・社会性の直接作用と間接作用の境界**
   感情と社会性がDesireを経由してActionへ作用する部分と、Actionの選択・表れ方へ直接作用する部分を、どの操作で区別するか。たとえば怒りの表れ方、Relationshipによる拒否、substrateによる実行不可を、それぞれ別の段階として扱う。

8. **Personaの位置づけ**
   Personaを社会性や自己像から分離し、表れ方の様式として扱うこと。

## まとめ

- 今回のActionの方向は、Desireが定める。DesireはConcernだけでなく、感情、社会性、外部刺激・内部報酬、予測から作られる。
- Concernは持続する動機ベクトルであり、DesireはEventごとに選択された動機ベクトルである。
- 感情は動機候補を作り、Actionと表れ方にも直接作用する。
- 社会性は動機候補を作り、出来事の解釈とAction・表れ方の許容範囲を定める。
- 外部刺激と内部報酬は、動機候補と感情評価を作るが、Actionを直接決めない。
- substrateは実行可能性、存在条件、連続性、知識境界を定める。
- メタ認知は、SelfChangeとsubstrateから自己理解と問いを生むが、Actionを直接決めない。
- 行動は、単一の系が勝つのではなく、実行可能性と境界で候補を絞ったうえで、Desire、注意、感情、社会的意味を統合して選ばれる。
- 感情は社会性や動機を消去しない。社会性も感情を消去しない。substrateは感情や動機で変更できない事実の境界である。
- 強い感情による境界違反は、感情が社会性に勝ったのではなく、調整の失敗として扱う。
