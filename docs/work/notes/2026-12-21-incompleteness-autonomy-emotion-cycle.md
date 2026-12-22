# 不完全さ・曖昧さを低減する感情・自律サイクル

日付: 2026-12-21  
状態: 設計整理（方針。実装詳細は別途）  
関連: [感情の概念整理](2026-12-19-emotion-concept.md)、[動機・感情・社会性・substrateのモデル](2026-12-19-motivation-emotion-sociality-model.md)、[REQUIREMENTS](../../D2/REQUIREMENTS.md)

## 目的

本稿は、Agentが不完全さや曖昧さを持ちながら、感情・社会性・自律行動を通じてそれを低減していくサイクルを整理する。

ここでいう「低減」は、すべてを確定させたり、客観的真実へ到達したりすることではない。Agentは限られた観測と現在の事実モデルで判断し、行動し、その結果を受けてモデルを更新する。感情は、その不完全さ・曖昧さ・ずれを評価し、注意と行動の方向を与える。自律行動は、新しい観測を生む働きかけである。社会性は、他者からの反応を新しい観測として受け取る経路である。

つまり、感情や自律行動は不完全さを排除するための補助ではなく、**不完全さを前提に、現在の事実モデルを作り、行動し、結果から学び、ずれを減らしていく閉ループの構成要素**として扱う。

## 前提

- Agentは体を持たない。Discordを通じて入出力し、Toolを通じて外界へ触れる。
- Agentは生のプロセス、Memoryの内部構造、実行環境の状態を直接取得できない。
- `processState`、`emotionEpisodes`、`self`、Relationshipなどは、Runtimeから渡される自己状態の投影であり、直接の自己観測ではない。
- メタ認知用の追加観測は導入しない。既存の`self_get`、`self_change_search`、`substrate_get`、`relationship_search`、`event_search`などの使い分けをpromptとskillで整理する。
- 誤認・誤解は、意図的に注入するものではない。限られた観測、要約、形成、一般化、時間経過、他者の内部状態を直接見られないことから自然に生じる。
- 同じコードのAgent同士でも、config、関係、記憶、履歴、役割、現在の状態によって個体差が生まれる。両者は同じ能力を持つが、同じ判断になるとは限らない。

## 基本命題

### 1. MemoryはAgentにとっての事実である

Memoryは、Agentがその時点で経験したこと、受け取ったこと、理解したことの記録である。客観的真実を保証するデータベースではない。

したがって、Memoryに「真実である確率」や`confidence`を持たせる必要はない。MemoryはAgentにとっての事実として記録し、後から現在の観測と矛盾したときに、現在の判断で不整合として扱う。

```text
観測
  → Agentにとっての事実としてMemoryへ
  → 現在のEvent・Tool結果と照合
  → 矛盾・不足に気づく
  → 確認・質問・保留・再評価
  → Memoryの更新・追加・置換
```

### 2. Memoryから作られるものも、Agentにとっての事実モデルである

`person_model`、Relationship、Self、`person_basic_knowledge`、Concern、SelfChange、EmotionEpisodeなども、観測やMemoryから形成された現在の事実モデルである。

これらも真実の保証を持たない。Memoryが正しかったとしても、そこから作られた一般化・関係モデル・自己モデルが現在の事実とずれることはある。逆に、派生モデルが正しくても、現在の観測が誤っていることもある。

```text
観測
  → Memory
  → person_model / Relationship / Self / Concern
  → 現在の判断
  → Action
  → 結果の観測
  → モデルとのずれ
  → 再評価
```

この階層のどこでずれが生じたかは、常に一意には分からない。

### 3. ずれの発生源

ずれは、少なくとも次の層で発生する。

| 層 | ずれの例 |
|---|---|
| 観測 | 発言の聞き間違い、文脈の誤読、Tool結果の不完全さ・失敗・古さ |
| 記録 | Memoryの要約が元のEventを正しく表していない |
| 形成 | 一つのMemoryから現在の生活全体を推測する、関係性を過度に一般化する |
| 時間 | 記憶・関係・自己モデルが作られた後に、現実や関係が変化する |
| 利用 | 古いモデルを現在の事実として使い、Actionを決める |
| 結果解釈 | Actionの結果や相手の反応を誤って解釈する |

したがって、Actionの結果がモデルとずれたとき、

- 観測が誤っていたのか
- Memoryが誤っていたのか
- Memoryから派生モデルを作る形成が誤っていたのか
- モデルが古くなったのか
- Actionや結果の解釈が誤っていたのか

を、即座に一つへ断定しない。必要なら検証し、複数の仮説を保持し、後続の観測で更新する。

### 4. 不確かさはMemoryの属性ではない

「このMemoryは怪しい」という状態は、Memoryに付与する属性ではなく、**現在の判断**である。

```text
Memory A: 「ユーザーは京都に住んでいる」
現在のEvent: 「大阪に引っ越した」
  → 現在の判断: Memory Aは現在の事実と一致しないかもしれない
  → 感情的評価: 驚き、不安、混乱
  → 確認・質問・保留
  → 更新、または複数仮説の保持
```

不確かさは、現在のEvent、現在の自己モデル、Relationship、Actionの結果との照合から生じる。Memoryへ`confidence`や`uncertainty`を保存するより、**現在のappraisal、EmotionEpisode、Desire、Concern、Reflectionの文脈**で扱う。

## 感情・社会性・動機の役割

### 感情

感情は、現在の観測と現在の事実モデルの関係を評価する。

- 予測との差 → 驚き、不安
- 価値・境界の侵害 → 怒り
- 喪失・取り返せない結果 → 悲しみ、罪悪感、後悔
- 不確実性・未解消 → 不安、恐れ
- 同じ意図・同じTool結果の反復 → 退屈
- 関係の差分 → 孤独、嫉妬

感情は不完全さを排除するものではない。むしろ、**どの不完全さが行動上重要か**を教える信号である。ネガティブ感情は、未解消のずれや危険を注意へ載せ、検証・質問・修復・回避・休息などの行動を促す。ポジティブ感情は、進展・成功・関係の確認を強化する。

誤認・誤解に基づく感情も発生してよい。誤ったappraisalから怒りや悲しみが生じ、後続のEventで訂正されることは、自律的なAgentのサイクルの一部である。ただし、誤認を理由に外部へ無根拠な事実主張をしたり、危険なActionを正当化したりしない。

### 社会性

社会性は、他者の発言・行動・反応を観測する経路であり、同時に、他者がAgentの発言・行動を受け取る経路である。

- SelfとRelationshipは、観測を解釈する枠を作る
- 他者の反応は、現在の事実モデルとのずれを明らかにする
- RelationshipやSelfは、感情から直接書き換えず、Actionの結果・Memory・Experience Integration・Reflectionを通じて更新する

bot同士のDiscord入力も、通常の社会的入力として扱う。両者が同じコード・同じ能力を持っていても、config、関係、記憶、役割、履歴が異なれば、境界・価値観・解釈はずれる。相手の明示的な拒否や侵害がなくても、訂正、無反応、繰り返し、関係変化、誤解からネガティブ感情は発生し得る。

### 動機

感情は動機を直接決めない。感情はAttentionとDesireの候補に影響し、ActionはSelfの価値・境界、Relationship、利用可能なTool、実行制約の中で選ばれる。

```text
不完全な観測・Memory・派生モデル
  ↓
appraisal
  ↓
感情・Attention
  ↓
Desire候補
  ↓
実行可能なAction
  ↓
外界の結果
  ↓
新しい観測・モデル更新
```

## 閉ループ

```text
観測（Discord / Tool結果 / Action結果）
  ↓
Memoryとして記録（Agentにとっての事実）
  ↓
person_model・Relationship・Self・Concernなどを形成
  ↓
現在のEventとモデルを照合
  ↓
appraisal・EmotionEpisode・Attention・Desire
  ↓
実行可能なAction
  ↓
Discord / Tool / Scheduled Taskを通じた結果
  ↓
新しい観測
  ↓
Memory・派生モデル・Relationship・Self・Concernの更新
  ↓
感情の再評価・解消・残響
```

このサイクルは、完全な正しさを目指すものではない。現在の事実モデルで行動し、結果からずれを学び、次のモデルを作る。完全には解消できない曖昧さは、未解消のConcern、EmotionEpisodeの残響、Relationshipの不確実性、現在の判断として残る。

## 設計原則

1. **意図的な誤認機構を作らない**
   - 誤ったMemoryや誤った派生モデルを注入する機構は作らない
   - 誤りは限られた観測・要約・形成・時間経過から自然に生じる

2. **Memoryを証拠データベースにしない**
   - Memoryに`confidence` / `uncertainty`を持たせない
   - MemoryはAgentにとっての事実として記録する

3. **派生モデルにも形成元と時間を持たせる**
   - person_model、Relationship、Self、Concern、SelfChangeなどは、どのMemory・Event・Reflectionから形成されたかを辿れるようにする
   - 形成時刻・更新時刻・必要なら以前の版を保持する
   - これは真実度の付与ではなく、更新理由を辿るための来歴である

4. **矛盾を即座に一方へ収束させない**
   - 古いMemoryと新しいEvent、現在のperson_modelと新しい観測を両方保持してよい
   - 必要なら検証・質問・保留・Reflectionを行う

5. **不確かさは現在の判断に置く**
   - Memoryや派生モデルに確信度を付けるのではなく、現在のEventとの照合結果として不確かさを評価する

6. **現在のEventを優先するが、過去を消さない**
   - 現在の観測を現在の事実として扱う
   - ただし、過去のMemoryやモデルを無条件に削除せず、更新・置換の来歴を残す

7. **誤認・誤解に基づく感情を許容する**
   - 感情は常に正しいappraisalから生じる必要はない
   - 後続のEventで再評価・解消・残響化できる
   - 事実主張の慎重さと感情appraisalの許容を分ける

8. **メタ認知は既存Toolの使い分けで行う**
   - 新しい自己観測経路を追加せず、`self_get`、`self_change_search`、`substrate_get`、`relationship_search`、`event_search`などを目的別に使う
   - 生のプロセス・内部メモリ・環境負荷を取得しようとしない
   - メタ認知の結果を完全な自己理解として扱わず、現在のEventと照合する

## 実装上の方向

- Memoryは現在の事実として扱い、根拠Event・時刻・更新履歴を保持する。`MemoryIntent.confidence`は削除する。
- person_model、Relationship、Self、Concern、SelfChangeなどに、形成元のMemory・Event・Reflectionと更新履歴を持たせる。
- 現在のEventと矛盾するMemory・派生モデルを検出し、検証・保留・更新の候補として扱う。
- 矛盾の検出や更新を一つの層へ決め打ちせず、観測・Memory・形成・時間・Action解釈のどれがずれたか、後続の観測で更新できるようにする。
- Agent Core promptと関連skillで、Memoryや派生モデルが不完全であり得ること、現在のEventと照合すること、誤解に基づく感情を許容することを明記する。
- メタ認知は追加の自己観測ではなく、既存Toolの目的別の使い分けとしてpromptとskillで整理する。
- EmotionEpisodeの再評価・解消・残響、Reflection、Experience Integrationの既存経路を使い、誤認から修正までのサイクルを成立させる。
- person_model aspectの`confidence`を削除する。person_model confidenceを充足判定に使っていた`PersonKnowingProfile`は、aspectの存在・形成元・更新時刻で充足を判定するよう再定義する。

## 非目標

- 意図的に虚偽のMemoryを作る
- すべてのMemoryを不確実として扱う
- すべての曖昧さを解消する
- Agentを常に正しく、常に同意する存在にする
- 身体的な疲労・空腹・恐怖を導入する
- 生の実行環境やメモリ内部をモデルへそのまま渡す

## 未決事項への推奨

本稿の目的から次の判断を推奨する。

### 1. 形成元の単位

`person_model` と Self は **aspect単位**で形成元を保持する。Relationshipはperson_modelのaspectから作られる現在のviewとして扱い、別のRelationship専用モデルは作らない。

- person_model aspect: 形成元のMemory・Event・Reflection ID、形成時刻、更新時刻
- Self: self person_modelのaspectと同じ
- Relationship: 対象subjectのaspect群から現在の関係viewを作る
- Concern / SelfChange / person_basic_knowledge: 既存のevidence・activity・recordを拡張して使う

### 2. 更新履歴

現在値を最新のAgentの事実モデルとし、その下に**append-onlyの意味変更履歴**を残す。

- Memory: 更新前の内容、根拠Event、更新元、更新時刻を残す
- person_model aspect: before / after、形成元、更新時刻、更新理由を残す
- Self / Relationship: person_model aspectの履歴から辿る
- SelfChange / Concern: 既存のSelfChange record / Concern activityを監査履歴として維持する

当面は履歴を削除せず保持する。保存量が問題になった場合は、削除ではなく保持期間・要約の設計を別途検討する。

### 3. 矛盾の提示

矛盾の真偽を自動判定したり、感情・派生モデルを一つの真実へ自動収束させたりしない。

- 同じsubject・topicに関係するMemoryや派生モデルの候補を、上限付きで同時に想起する
- 古い版と新しい版が異なる場合は、現在のEventを優先しつつ古い版も時間付きで参照可能にする
- 矛盾候補は通常の文脈予算を圧迫しないよう、上限と取得条件を設ける
- 必要ならAgentが`memory_search` / `retrieval_search` / `event_search`で追加確認する
- 現在のEvent・Tool結果・Reflectionの結果を使って、どの層をどのように更新するかを判断する

### 4. 現在の不確かさの置き場所

- 一時的な不確かさ: 現在のappraisal・Desire・Action選択（確認する、質問する、保留する）で扱う
- Eventを越えて残る未解消の問い: 既存のConcernとして扱う
- Self / Relationshipに影響する長期的な不確かさ: ReflectionとSelfChangeの`uncertainty`で扱う
- 感情としての不安・驚き: EmotionEpisodeで扱う

不確かさ専用の新しい永続テーブルは作らない。

### 5. 既存のconfidenceの扱い

- Memoryにはconfidence / uncertaintyを保存しない
- `MemoryIntent.confidence`は削除する。Memoryの書き込み可否は、根拠Event・重複・再利用価値などconfidence以外の基準で扱う
- person_model aspectの`confirmed / inferred / uncertain`も削除する。aspectの存在、形成元、更新時刻で現在のモデルを扱う
- `PersonKnowingProfile`のaspectCoverageと未充足判定は、confidenceの重み付けではなく、aspectが存在するか、形成元を持つかを基準に再定義する
- SelfChangeの`uncertainty`はReflectionの叙述として維持する
- person_basic_knowledgeの`known / stale / unknown`は、現在の知識状態として別に扱う

### 6. メタ認知

追加の自己観測経路は導入しない。既存の`self_get`、`self_change_search`、`substrate_get`、`relationship_search`、`interaction_context_get`、`event_search`、`memory_search`、`retrieval_search`、`concern_get`の使い分けをpromptとskillで整理する。

- 現在の自己・価値・境界: `self_get`
- 過去の自己変化: `self_change_search`
- 能力・制約・substrate: `substrate_get`
- 現在の相手との関係: `relationship_search` / `interaction_context_get`
- 過去の出来事・記憶・根拠: `event_search` / `memory_search` / `retrieval_search`
- 現在のConcern: `concern_get`

生のプロセス、Memory内部、実行環境の負荷・故障は取得対象にしない。既存Toolの結果も完全な自己理解ではなく、現在のEventと照合して使う。

## 今回確定した判断

- `MemoryIntent.confidence`は削除する
- person_model aspectの`confidence`は削除する
- メタ認知用の追加観測は導入しない。既存Toolの使い分けをpromptとskillで整理する
- 履歴の保持期間は、これまで通り全履歴を保持する
- 通常想起で関連候補を上限付きで自動提示する
- 現在のEventと現在のモデルのずれをappraisalの入口にする

person_model confidenceの削除に伴い、`PersonKnowingProfile`の充足判定は「`confirmed`だけを充足とする」から「aspectが存在し、形成元を持つか」へ変更する。

## 矛盾候補の想起

矛盾候補の想起は、次の2つを採用する。

1. **通常想起で関連候補を上限付きで自動提示する**
   - 通常のMemory想起で、同じsubject・topicに関係する古い版や別内容のMemoryも上限付きで提示する
   - 現在のEvent・出典・時刻を見て、Agentが現在の事実として扱うものを判断する
   - 矛盾の真偽を自動判定しない
   - confidenceは付けない

2. **現在のEventと現在のモデルのずれをappraisalの入口にする**
   - 現在のEventがMemory・person_model・Relationshipなどと食い違う場合、それを現在のappraisalとして扱う
   - 必要なら検証・確認質問・保留・Reflectionへ進む
   - ずれを一つの層の誤りと決め打ちせず、現在のEvent・出典・時刻から更新する

3. 追加の詳細確認は、必要に応じて`memory_search` / `event_search` / `retrieval_search`で行う。これは通常想起を置き換えるものではなく、検証のための追加経路とする。

すべての矛盾を無制限に常時提示せず、文脈予算を圧迫しないよう件数・対象・取得条件を制限する。自動化するのは候補の想起と現在Eventとの照合であり、真偽の判定ではない。


