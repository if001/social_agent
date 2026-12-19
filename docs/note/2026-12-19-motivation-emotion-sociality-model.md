# 動機・感情・社会性・substrateのモデル

日付: 2026-12-19  
状態: 概念整理（一部実装済み、統合は未実装）  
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

1. 行動の目的は、ConcernとDesireが中心になって定める。
2. Desireは動機だけの出力ではない。Attention、感情Episode、Self、Relationship、実行可能性を加味した、今回のための現在のコミットメントである。
3. 感情は行動を直接決めない。注意、意味づけ、行動傾向、表れ方を変える。
4. 社会性は行動の解釈枠であり、同時に行動と表れ方の制約になる。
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

Concernは、複数Eventにわたって残る関心と動機の核である。Desireは、今回のEventで何をしたいか、どの対象へ向かうかを表す。

Concernは長期的な目的と持続性を与える。Desireは、そのConcernを今回どのように進めるか、あるいは今回だけ別の対象へ向かうかを決める。

Desireは動機だけの出力ではない。現在のConcern、AttentionCandidate、Self、Relationship、Prediction、感情Episode、実行可能性を加味した、今回のコミットメントとして扱う。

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

## 何が優位なのか

一つの固定的な順位表で説明しない。局面ごとに、異なる種類の優先が働く。

| 局面 | 主に決めるもの | 他の要素の働き |
|---|---|---|
| 実行可能性 | substrate、Runtimeの制約 | 感情と動機は代替案、依頼、保留へ変換する |
| 行動の許容範囲 | Selfの価値・境界、Relationship、規範 | 感情は表れ方へ漏れ得る。動機は代替案を探す |
| 行動の目的 | Concern、Desire | 感情と社会性はDesireの形成へ影響する |
| 注意と緊急性 | 感情Episode | 動機と社会性は再解釈、抑制、優先順位の調整を行う |
| 状態の更新権限 | 各系の更新経路 | 感情がConcernやSelfやRelationshipを直接書き換えない |
| 表れ方 | 社会性による調整と、感情の残響 | 抑制は成功する場合も失敗する場合もある |
| 自己理解と存在論 | メタ認知、SelfChange、substrate | Actionを直接決めず、ConcernやDesireの材料になる |

### 目的は動機、緊急性は感情、許容は社会性、可否はsubstrate

- 何をしようとしているかは、ConcernとDesireが中心になって決める。
- 何が強く見えるか、何を急ぎたいかは、感情Episodeが変える。
- 何が許されるか、どう解釈するかは、SelfとRelationshipが定める。
- 何が実際にできるかは、substrateとRuntimeの制約が定める。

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

- 感情はAttentionCandidateと現在のDesireに影響する。
- 強い感情はそのEventの行動目的を一時的に変え得る。
- ただし、保存されたConcernを直接置き換えない。
- 新しいConcernにするかは、複数Eventの反復、価値との整合、Experience Integration、Reflectionを経て判断する。

### 動機 ⇔ 社会性

- Relationshipの不足や違和感がConcernの候補になる。
- Selfの価値や境界がDesireの形を変える。
- 動機に基づく行動がRelationshipを変える。
- Relationshipの変化が新しいConcernを生む。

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
   → AttentionCandidate

4. 現在のDesireを決める
   Concern
   × AttentionCandidate
   × Self / Relationship
   × EmotionEpisode
   × substrateの実行可能性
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

## この整理で決める必要があること

1. **AttentionCandidateの統合規則**  
   動機由来、社会性由来、感情由来の候補を、どの単位で同じ候補集合へ入れるか。感情の対象と候補のlabelをどう照合するか。候補を単一の点数へ合算せず、対象と根拠を保つ方法。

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

8. **Personaの位置づけ**  
   Personaを社会性や自己像から分離し、表れ方の様式として扱うこと。

## まとめ

- 動機は行動の目的と持続性を定める。
- 感情は注意、意味づけ、行動傾向、表れ方を変える。
- 社会性は出来事の解釈と、行動・表れ方の許容範囲を定める。
- substrateは実行可能性、存在条件、連続性、知識境界を定める。
- メタ認知は、SelfChangeとsubstrateから自己理解と問いを生むが、Actionを直接決めない。
- 行動は、単一の系が勝つのではなく、実行可能性と境界で候補を絞ったうえで、目的、注意、社会的意味を統合して選ばれる。
- 感情は社会性や動機を消去しない。社会性も感情を消去しない。substrateは感情や動機で変更できない事実の境界である。
- 強い感情による境界違反は、感情が社会性に勝ったのではなく、調整の失敗として扱う。
