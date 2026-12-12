# RelationshipとPersonKnowledgeの設計メモ

日付: 2026-12-13  
状態: 設計メモ（コード変更なし）  
関連: [ConversationとConcernのレイヤー整理](2026-12-12-conversation-concern-layers.md)

## 目的

ユーザーや別のbotに対する関心が弱く、
「旅行は楽しめた？」「仕事の方はどう？」のような
相手を気にかける質問が生まれにくい問題を整理する。

Relationshipは人物モデルとして維持し、
相手について何を知っているかを扱う
PersonKnowledgeを別に置く。

PersonKnowledgeはMemoryのコピーではなく、
Memoryから抽出した派生知識とする。

## レイヤー

```text
Memory:
  事実・出来事・予定・発言の正本

PersonKnowledge:
  Memoryから抽出した人物知識
  既知・未知・鮮度・coverage

Relationship:
  安定した人物像と関係性

Feeling:
  Event・Relationship・PersonKnowledgeの appraisal

Mood:
  Feelingの蓄積

Concern:
  長期的な関心対象

Desire:
  今回の質問・行動
```

PersonKnowledgeは質問を決めない。
質問するか、何を聞くかはConcernとDesireが決める。

## Relationship

Relationshipは現在の役割を維持する。

```text
- 価値観・関心
- 考え方
- コミュニケーションの好み
- 信頼性・境界
- 現在の距離感
```

Relationshipは2〜4文の人物像であり、
日付・予定・個別Event・未完了Taskは持たない。

具体的な事実はMemoryに置き、
PersonKnowledgeがその索引と鮮度を持つ。

## PersonKnowledge

PersonKnowledgeは、Memoryから抽出した
人物知識のmaterialized viewである。

```ts
type PersonKnowledge = {
  subjectId: string;

  dimensions: Record<PersonDimension, DimensionState>;

  topics: PersonTopic[];
};

type DimensionState = {
  status: "unknown" | "thin" | "known" | "stale";
  evidenceMemoryIds: string[];
  lastConfirmedAt?: string;
};

type PersonTopic = {
  label: string; // 自由な自然言語
  statement: string;
  evidenceMemoryIds: string[];
  observedAt: string;
};
```

Memoryが正本であり、
PersonKnowledgeは再構築可能な派生知識とする。

### Memory schemaを変えない

Memoryへ次のfieldを追加しない。

```text
aspect
volatility
confidence
confirmedAt
```

Memoryのkindはそのまま使う。

人物知識の抽出はExperience Integration、Reflection、
またはMemory更新後の処理で行い、
PersonKnowledgeへ投影する。

## PersonDimension

PersonDimensionは、人物理解のcoverageに使う
Runtime管理の固定enumである。

```ts
type PersonDimension =
  | "name"
  | "age"
  | "work"
  | "residence"
  | "family"
  | "relationships"
  | "values"
  | "boundaries"
  | "recent-life"
  | "plans";
```

LLMにはIDではなく、このenumの値を出力させる。

```json
{
  "dimension": "work",
  "topic": "仕事の体制変更",
  "statement": "仕事の体制が変わった"
}
```

「仕事」「職場」「仕事について」のような
自由なdimensionLabelは出力させない。
LLMはenum `work`を選ぶ。

これにより、表記揺れの対応表を持たなくてよい。

### 初期値

固定dimensionは初期状態でunknownを持つ。

```text
name: unknown
age: unknown
work: unknown
residence: unknown
family: unknown
relationships: unknown
values: unknown
boundaries: unknown
recent-life: unknown
plans: unknown
```

### 優先順位

```text
基本:
  name
  work
  residence

関係:
  family
  relationships
  values
  boundaries

現在:
  recent-life
  plans
```

優先順位は質問順ではない。
Desire Selectorがcoverage、Relationship、Event、
Concern、Moodから今回の質問を決める。

## open topic

事前に候補を作れない話題は、
自由な自然言語のPersonTopicとして保持する。

```text
iEEGとfNIRSの座標対応
宮崎駿作品の機械の動き
京都の寺院
猫の種類
```

open topicは、

```text
- coverageを持たない
- 初期値を列挙しない
- unknown判定に使わない
- 広く受け入れる
```

LLMにcanonical IDを出させない。

dimensionが曖昧、またはどのdimensionにも属さない場合:

```json
{
  "dimension": null,
  "topic": "iEEGとfNIRSの座標対応",
  "statement": "座標対応の違いが気になっている"
}
```

`dimension: null`は、
open topicとしてだけ保持し、coverageには使わない。

## 未知の表現

未知は、全topicの初期値ではなく、
固定dimensionのcoverageで表現する。

```text
name: unknown
work: unknown
plans: known
```

旅行をたくさん知っていても、

```text
name: unknown
work: unknown
```

なら、基本的な人物理解は不足している。

```text
topics:
  - 来週の旅行
  - 京都の寺院
  - 旅行の目的
```

この状態では、旅行の深掘りより
基本dimensionの不足を優先できる。

## QuestionCandidateは作らない

質問を生成する独立したモデルや処理は追加しない。

PersonKnowledgeが提供する:

```text
dimension coverage
dimensionの鮮度
open topic
最近のMemory
Relationship
```

をConcernとDesireが解釈し、
今回の質問を決める。

例:

```text
PersonKnowledge:
  name: unknown
  work: unknown
  plans: known
  topics: 来週の旅行

Concern:
  ユーザーの生活の変化

Desire:
  基本情報を自然に知る質問をする
```

## 抽出

```text
Memory
  ↓
人物知識抽出
  ↓
LLM出力:
  dimension: enum | null
  topic: 自由な自然言語
  statement: 短い知識
  ↓
Runtime:
  dimension enumをcoverageへ反映
  topicをopen topicとして保持
  Memory IDをevidenceとして付与
```

LLMはIDを出さない。
Runtimeはenum値とMemory IDだけを対応付ける。

## kind

kindはPersonDimensionの定義に固定する。

```text
name:
  stable

work:
  slow

residence:
  slow

plans:
  episodic
```

open topicはkindを持たなくてよい。
必要ならtopicの性質から補助的に扱う。

## 再質問

```text
stable:
  一度知ったら再質問しない

slow:
  一定期間後、または変化の兆候がある場合だけ確認

episodic:
  一度フォローアップし、結果を得たら閉じる
```

「仕事の方はどう？」はslowとして再確認できる。
「引っ越した？」はstableに近く、
変化の兆候がない限り再質問しない。

## FeelingとMood

MoodはFeelingの積み重ねのまま維持する。

```text
Relationship
PersonKnowledge
  ↓
Feelingのappraisal入力
  ↓
Feeling
  ↓
Mood
```

例:

```text
相手をよく知らない
  → curiosity / vigilance

関係が安定している
  → calm / relief

知らないのに踏み込まれた
  → vigilance / anxiety
```

RelationshipやPersonKnowledgeを
Moodへ直接足さない。

MoodはAttentionの重み調整に使う。

```text
anxiety / vigilance高:
  関係の未解決、知らない相手、境界を優先

calm / joy高:
  論文、探索、遊びを優先

boredom高:
  新規性、別の対象、遊びを優先
```

## 未決事項

1. PersonDimensionの最終的なenum集合。
2. PersonKnowledgeの抽出タイミング。
   - Memory commit後
   - Experience Integration後
   - Reflection後
3. open topicの表示用正規化をどこまで行うか。
4. PersonKnowledgeの再構築とMemory削除時の扱い。
5. dimension coverageの閾値。
   - thin / known / staleの判定
6. `lastAskedAt`をPersonKnowledgeに持つか、
   Memory・Conversation側の事実から導出するか。

## 結論

```text
Relationship:
  安定した人物モデル

PersonKnowledge:
  Memoryから抽出した人物知識
  固定dimensionのcoverage
  open topic
  Memoryを正本とする派生知識

固定dimension:
  LLMにenumを出力させる
  初期unknownを持つ
  優先順位を持つ

open topic:
  自由な自然言語
  coverageを持たない
  IDをLLMに出力させない

質問:
  PersonKnowledgeは決めない
  ConcernとDesireが決める

Mood:
  Feelingの積み重ね
  PersonKnowledgeとRelationshipはFeelingの appraisal入力
```

この構造により、

```text
旅行をたくさん知っているが名前を知らない
```

をcoverageで表現しつつ、
表記揺れとMemoryの二重管理を避けられる。
