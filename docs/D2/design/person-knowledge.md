# RelationshipとPersonBasicKnowledgeの設計

- D-55：Relationshipは相手に対するperson_modelとして保持し、PersonBasicKnowledgeは基本情報のcoverageとaskPolicyを表す。

## 要件との関係

- FR-7、FR-43、FR-90、FR-91、FR-94、FR-97、NFR-1

## 位置づけ

ユーザーや別のbotに対する関心が弱く、
「旅行は楽しめた？」「仕事の方はどう？」のような
相手を気にかける質問が生まれにくい問題を整理する。

Relationshipは人物モデルとして維持し、
基本情報のcoverageだけを持つ
PersonBasicKnowledgeを別に置く。

旅行・論文・プロジェクト・予定・興味などの
具体的な話題はMemoryに置く。

## レイヤー

```text
Memory:
  事実・出来事・予定・発言の正本

PersonBasicKnowledge:
  基本情報をどれだけ知っているか
  coverageと鮮度

Relationship:
  解釈された人物像と関係性

EmotionEpisode:
  Event・Relationship・PersonBasicKnowledgeの対象付き感情評価・残響

Concern:
  長期的な関心対象

Desire:
  今回の質問・行動
```

PersonBasicKnowledgeは質問を決めない。
質問するか、何を聞くかはConcernとDesireが決める。
Agent Coreはknown valueだけをpersonBasicValuesとして受け取り、呼び名や仕事を自然な会話に使う。coverageとaskPolicyは渡さない。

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

values / boundaries / communication styleは
Relationshipだけに置く。

### 知識量とRelationship

PersonBasicKnowledgeとPersonKnowingProfileのcoverageは、相手について知っている情報の量を表す。信頼・親密さ・敵意・関係継続の意思を表さない。

- `stable=true`は基本情報が会話に使える程度にknownであることを示す。関係の安全を保証しない。
- `basicCoverage`と`personModelCoverage`は知識量である。trustやdistanceの数値ではない。
- 関係の態度・距離はperson_modelの`stance`、許容範囲は`boundaries`、好みは`communicationStyle`から読む。
- 社会性による感情の表れ方の調整は、これらのknowledge状態とperson_modelを入力にする。
- PersonBasicKnowledgeを更新しても、Relationshipや感情Episodeを直接変更しない。

## PersonBasicKnowledge

PersonBasicKnowledgeは、
Memoryから抽出した基本情報の値とcoverageを持つ。

```ts
type PersonBasicKnowledge = {
  subjectId: string;
  subjectKind: "user" | "peer";

  stable: boolean;

  fields: Partial<Record<BasicFieldId, BasicField>>;
};

type BasicField = {
  status: "unknown" | "known" | "stale";
  value?: string;
  evidenceMemoryIds: string[];
  lastConfirmedAt?: string;
};

type BasicFieldId =
  | "callName"
  | "pronouns"
  | "language"
  | "timezone"
  | "location"
  | "occupation"
  | "affiliation"
  | "workStudyStatus"
  | "livingSituation"
  | "age";
```

Memoryが根拠の正本であり、
PersonBasicKnowledgeはfieldのvalueを保持する派生知識とする。
fieldのrowがない場合はunknownとして扱い、unknownのrowを事前に作らなくてよい。
PersonBasicKnowledgeを初期設定ファイルや受信Eventから直接書き込む経路は持たない。

### Memory schemaを変えない

Memoryへ次のfieldを追加しない。

```text
aspect
volatility
confidence
confirmedAt
```

Memoryのkindも変えない。

旅行・論文・予定・興味などは、
既存のMemory kindのまま保持する。

PersonBasicKnowledgeへの抽出はReflectionで行う。

## 基本情報のfield

| field | 内容 | kind | 質問方針 |
|---|---|---|---|
| `callName` | 呼び名・ハンドル・表示名 | stable | natural |
| `pronouns` | 使ってほしい呼称 | stable | if-relevant |
| `language` | 主に使う言語 | stable | if-relevant |
| `timezone` | 生活時間帯 | stable | if-relevant |
| `location` | 都市・国など | slow | natural |
| `occupation` | 仕事・学業の役割 | slow | natural |
| `affiliation` | 所属・会社・学校など | slow | natural |
| `workStudyStatus` | 働いている・学生など | slow | if-relevant |
| `livingSituation` | 一人暮らし・家族と同居など | slow | if-relevant |
| `age` | 年齢 | stable | if-relevant |

### 質問方針

```ts
type AskPolicy =
  | "natural"
  | "if-relevant"
  | "do-not-ask";
```

```text
unknown
  ≠ 今すぐ聞くべき
```

`unknown`は「まだ知らない」であり、
質問義務ではない。

`age`と`livingSituation`も他の基本情報と同じく、
Eventに自然なhookがある場合だけ確認する。

相手が自分から話した場合は、
knownとして保持する。

## 初期値

すべてのfieldは初期状態でunknownである。

```text
callName: unknown
pronouns: unknown
language: unknown
timezone: unknown
location: unknown
occupation: unknown
affiliation: unknown
workStudyStatus: unknown
livingSituation: unknown
age: unknown
```

## 具体例

旅行をたくさん知っているが、
呼び名と仕事を知らない。

```text
PersonBasicKnowledge:
  callName: unknown
  occupation: unknown
  location: unknown

Memory:
  来週京都へ旅行に行く
  旅行の目的は寺院巡り
  仕事の体制が変わった
```

この状態では、

```text
旅行の話題はMemoryにある
しかし基本情報はunknown
```

である。

したがって、

```text
旅行の深掘りより、
会話の流れで基本情報を自然に知る
```

判断ができる。

## MemoryとPersonBasicKnowledgeの関係

```text
Memory:
  事実・出来事・予定・発言の正本

PersonBasicKnowledge:
  基本情報のcoverageと鮮度
  Memoryへの参照

Relationship:
  人物像としての解釈
```

例:

```text
Memory:
  m1: ユーザーは仕事の体制が変わったと言った

PersonBasicKnowledge:
  occupation:
    status: known
    evidenceMemoryIds: [m1]
    lastConfirmedAt: ...
```

PersonBasicKnowledgeはvalueを持つ。
Memoryはvalueの根拠であり、valueはfieldの回答として正規化する。

## 時間と否定

### 基本情報の鮮度

基本情報は`lastConfirmedAt`でstaleを判定する。

```text
occupation:
  lastConfirmedAt: 3か月前
  → stale

location:
  lastConfirmedAt: 1年前
  → stale
```

### 不確実・仮定

```text
「引っ越すかもしれない」
```

はMemoryに残す。

```text
locationを変更しない
staleのまま
```

### 否定

```text
「引っ越していない」
```

は現在のlocationを確認する材料になる。現在値と同じvalueをclaimとして返し、valueを変えずlastConfirmedAtだけを更新する。まだ値がunknownならclaimを返さない。

```text
location:
  status: known
  lastConfirmedAt: 今回
```

### 変更

```text
「引っ越した」
「仕事を辞めた」
```

は新しいMemoryとして保存し、
PersonBasicKnowledgeの該当fieldを更新する。

古いMemoryは削除しない。

### 予定

旅行・出張・イベントは、
PersonBasicKnowledgeではなくMemoryに置く。

```text
Memory:
  来週旅行に行く

Memory:
  旅行後、結果不明
```

時間経過後のフォローアップは、
MemoryとDesireで扱う。

## 抽出はReflectionで行う

```text
Experience Integration
  ↓
Memory
  ↓
Reflection
  ↓
PersonBasicKnowledge抽出
```

Reflectionなら、

```text
- 複数Memoryをまとめて見られる
- 既存Relationshipと照合できる
- 抽出結果を監査できる
- 再実行しやすい
```

### 実行契機

- 日次Reflectionは全targetを実行し、`person-basic`を含む
- `person-review`は`person-basic`と`relationship`だけを実行する
- PersonBasicKnowledgeは受信Eventから直接更新せず、Reflectionで更新する

### 抽出単位

- 1 unitはsubject×fieldとする
- Runtimeが`personBasicTarget`でsubjectId、subjectKind、fieldを固定する
- 現在値を比較できるよう、抽出単位に`currentValue`、`lastConfirmedAt`、根拠Memoryを渡す
- 1回の抽出で1fieldだけ更新する
- 1回のPersonBasicKnowledge抽出で複数unitを処理してよい
- LLMの1出力は1claimのままとし、配列は返さない

### 出力は1claim

claimはfieldの値を確定できた場合だけ返す。LLM出力は配列にしない。

```ts
type PersonBasicClaimExtraction = {
  value: string;
};
```

subjectId、subjectKind、fieldはRuntimeが固定するため、modelは返さない。

- `claim`がある場合だけ、そのvalueを現在値と比較する
- 仮定・推測など、値を確定できないMemoryではclaimを返さない
- 現在値を維持する否定だけのMemoryでは、現在値と同じvalueをclaimとして返す
- 値が現在値と同じなら確認、異なるなら更新候補として扱う

`assertion`と`confidence`はclaimに持たせない。

### 抽出対象

```text
対象:
  callName / pronouns / language / timezone
  location / occupation / affiliation
  workStudyStatus / livingSituation / age

対象外:
  旅行・論文・プロジェクト・予定・興味
```

対象外はMemoryのままにする。

## knownの更新

### 更新対象

knownのfieldも、次の条件を満たす場合はstaleを待たずに再抽出する。

- そのsubjectについて、`lastConfirmedAt`より後に`occurredAt`を持つMemoryがある
- そのMemoryから対象fieldの値を確定できる

新しいMemoryがないknown fieldは再抽出しない。unknownとstaleのfieldは従来どおり抽出対象にする。

### 抽出入力

Reflectionへ次を渡す。

- subjectId、subjectKind、field
- 現在のvalue
- lastConfirmedAt
- 新しいMemoryを中心にした根拠Memory

Reflection modelは現在値と新しい根拠を比較し、確定値がある場合だけ`claim`を返す。

### 更新規則

| 現在の状態 | claim | 結果 |
|---|---|---|
| unknown | valueあり | `known`として新規作成 |
| known | 現在値と同じvalue | valueを維持し、evidenceMemoryIdsとlastConfirmedAtを更新 |
| known | 現在値と異なるvalue | valueを上書きし、evidenceMemoryIdsとlastConfirmedAtを更新 |
| known | claimなし | 変更しない |
| known | 新しいMemoryが複数あり、値が矛盾 | 自動で上書きしない |

同じ値の確認でも、`lastConfirmedAt`を根拠Memoryの`occurredAt`へ更新する。

knownの値を上書きした場合、以前のvalueは保存しない。履歴tableやpreviousValue列は追加しない。古いMemory自体は削除しない。`evidenceMemoryIds`は新しい値を支持するMemoryへ置き換える。

### staleとの関係

staleはfieldの値の鮮度を示すstatusであり、knownの更新契機を待つ状態ではない。knownの更新は新しいMemoryを根拠に実行する。staleの閾値とstatusの保存方法は別に決める。

## 他層との関係

- Agent Coreはknownのvalueだけを`personBasicValues`として受け取る。coverageとaskPolicyは渡さない
- Desire SelectorはPersonBasicKnowledge全体、PersonKnowingProfile、AttentionCandidateを受け取る。unknown/staleのfield、stable、askPolicyを使って質問や話題選択を判断する
- AttentionはcallNameや基本情報のstatusからname-gap、basic-gapを作る。これらの候補はDesireを直接決めない
- 感情はPersonBasicKnowledgeの値を強度の根拠にしない。knownのcallNameは感情のtargetLabelをsubjectへ解決するlabelに使う。subjectKindはユーザー・相手のlabel付けに使う
- person_modelは基本情報とは別の人物像である。PersonBasicKnowledgeの更新でperson_modelを自動更新しない

## Desire Selectorとの接続

具体的な手順をskillまたはsystem promptに書く。

### 入力

```text
Event
PersonBasicKnowledge
Relationship
関連Memory
Concern
EmotionEpisode
Histories
```

### 手順

```text
1. Eventの相手を特定する

2. PersonBasicKnowledgeのcoverageを読む

3. askPolicyとRelationshipのboundaryを確認する

4. 関連Memoryから最近の予定・変化・未完了を読む

5. 自然なhookがあるか確認する

6. Desireを決める
```

### 判断規則

```text
基本情報がunknown:
  自然なhookがあり、askPolicyが許す場合だけ聞く
  それ以外は観察・共有を優先

slow情報がstale:
  変化の兆候がある場合だけ確認

Memoryに予定・結果不明:
  一度だけフォローアップ

values / boundariesがunknown:
  直接質問しない
  会話から観察する

age / livingSituation:
  他の基本情報と同じく、自然なhookがある場合だけ確認する

stable情報がknown:
  再質問しない
```

### 例

```text
PersonBasicKnowledge:
  callName: unknown
  occupation: unknown
  location: unknown

Memory:
  京都旅行の予定

Desire:
  旅行の深掘りより、
  会話の流れで呼び名や仕事を自然に知る
```

```text
PersonBasicKnowledge:
  callName: known
  occupation: known
  location: known

Memory:
  京都旅行の予定
  旅行後、結果不明

Desire:
  旅行は楽しめた？
```

## 旧設計の記録：MoodとAttention

> この節はMoodを使っていた旧Attention設計の記録である。現在は作動感情EpisodeをAttentionCandidateのemotion候補として扱う。

### 状態

```text
RelationshipStability:
  PersonBasicKnowledgeのcore fieldを
  知っているかで判定する
  callNameがknown、かつoccupationまたはlocationがknown

PersonFamiliarity:
  PersonBasicKnowledgeの充足度

Mood:
  anxiety / vigilance / calm / joy / boredom
```

```text
RelationshipStabilityは、現在は
PersonBasicKnowledgeのcore fieldで判定する。
trustやboundaryの複雑な判定はまだ持たない。

### Attention score

```text
score(candidate) =
  w_concern * concernRelevance
  + w_gap * personGap
  + w_stability * (1 - relationshipStability)
  + w_followup * followUpUrgency
  + w_novelty * novelty
  + w_social * socialObligation
  + moodBias
```

`personGap`はPersonBasicKnowledgeのfieldだけを使う。

```text
callName unknown
occupation unknown
location unknown
```

### 旧設計：Mood bias

```text
anxiety / vigilance高:
  personGap
  relationshipStability
  followUpUrgency
  の重みを上げる

calm / joy高:
  concernRelevance
  novelty
  play
  の重みを上げる

boredom高:
  novelty
  exploration
  の重みを上げる
```

### botごとの個性

設定例:

```text
好奇心の強いbot:
  w_novelty: 高
  w_concern: 中
  w_stability: 中

慎重なbot:
  w_stability: 高
  w_gap: 高
  w_novelty: 低

関係重視のbot:
  w_social: 高
  w_stability: 高
```

AttentionはDesireを直接決めず、
候補の上位3件をDesire Selectorへ渡す。

## 評価シナリオ

```text
1. 新しい相手
   - 旅行の話を多く知っていても
     基本情報がunknownなら深掘りしない
   - 自然なhookがなければ質問しない

2. 仕事の変化
   - occupationがstale
   - 変化の兆候がある
   → 「仕事の方はどう？」

3. 旅行のフォローアップ
   - Memoryに旅行の予定
   - 旅行後、結果不明
   → 一度だけ結果を聞く

4. 引っ越し
   - locationがknown
   - 変化の兆候なし
   → 再質問しない

5. 価値観
   - valuesがunknown
   → 直接質問しない
   → 会話から観察する

6. 否定・不確実
   - 「引っ越すかもしれない」
   → locationを変更しない

7. 時間
   - Memoryの予定が過去になる
   → 結果不明として扱う

8. RelationshipとPersonBasicKnowledge
   - 同じ内容を二重保存しない
   - valuesはRelationshipだけ

9. 抽出
   - 1 Memoryに複数の基本情報
   → 抽出単位ごとに1claim
   → 重複しない

10. 旧設計：botごとのMood
   - 慎重なbotは不安定時に人物理解を優先
   - 好奇心の強いbotは安定時に探索を優先

11. knownの更新
   - knownのcallNameに新しいMemoryで別の値が示される
   → 以前の値を保存せず上書きする
   - 新しいMemoryが現在値と同じ
   → valueを維持し、lastConfirmedAtだけ更新する
   - 新しいMemoryが仮定・不確実
   → valueとlastConfirmedAtを変更しない
```

## 未決事項

1. BasicFieldIdの最終的なenum集合。
2. fieldごとのaskPolicyの既定値。
3. `lastAskedAt`をPersonBasicKnowledgeに持つか、
   Memory・Conversationから導出するか。
4. PersonBasicKnowledgeの再構築とMemory削除時の扱い。
5. `stale`のfieldごとの閾値。
6. Attentionの重みの初期値。

## 結論

```text
PersonBasicKnowledge:
  locale / work-study / lifeの基本情報
  coverageと鮮度だけを持つ
  Memoryを正本とする派生索引
  具体的な話題は持たない

Memory:
  旅行・論文・プロジェクト・予定・出来事・発言

Relationship:
  価値観・境界・コミュニケーション・距離感

質問:
  PersonBasicKnowledgeは決めない
  Memoryのhook、askPolicy、Relationship、Concern、Desireが決める

EmotionEpisode:
  対象付き感情評価・解消・残響
  PersonBasicKnowledgeとRelationshipは感情評価の入力
```

この構造により、

```text
旅行をたくさん知っているが名前を知らない
```

をcoverageで表現しつつ、
Memoryの二重管理と表記揺れを避けられる。

具体的な話題はMemoryに残すため、
PersonBasicKnowledgeに未知の話題を列挙する必要もない。
