# 相手を知るStageとレイヤーへの影響

日付: 2026-12-14  
状態: 設計メモ（コード変更なし）  
関連: [RelationshipとPersonBasicKnowledgeの設計メモ](2026-12-13-person-knowledge-model.md)

## 目的

ユーザーや別のbotを深く知っていく流れを、
固定された段階ではなく、Memory / person_models / PersonBasicKnowledgeの蓄積から
連続的な「知っている度合い」として扱う。

その度合いが、Concernのfocus選択、Attention、Desire、Agent Core、Skillへ
どのように影響するかを整理する。

## 想定する流れ

```text
1. PersonBasicKnowledgeを一部埋める
   - 名前など
   - すべてを最初に埋める必要はない

2. 人となりを知る
   - ユーザーや別botに対するMemory / person_modelsを増やす

3. 自分の興味のあることを調べる
   - web、論文、調査など
```

1→2→3を完全に分けない。

```text
Stage 2の頻度が高い
  ↓
Memory / person_modelsが蓄積
  ↓
Stage 2とStage 3が同程度
  ↓
Stage 3の頻度が上がる
```

## KnowingLevel

固定Stageではなく、次の3つから算出する。

```ts
type PersonKnowingProfile = {
  subjectId: string;
  basicCoverage: number;
  topicBreadth: number;
  topicDepth: number;
  personModelCoverage: number;
};
```

### basicCoverage

PersonBasicKnowledgeから算出する。

```text
callName
occupation
location
など
```

### topicBreadth

相手に関するMemoryをembeddingでクラスタリングし、
話題の広さを表す。

```text
cluster = 一つの話題
```

推奨する指標:

```text
topicCount:
  有効なcluster数

topicDepth:
  clusterあたりのMemory数（平均または中央値）

topicBalance:
  cluster間の偏りの少なさ
```

```text
topicBreadth =
  topicCountを飽和させた値 * topicBalance
```

例:

```text
cluster A: 8件
cluster B: 7件
cluster C: 6件
  → topicCount 3、topicBalance 高い

cluster A: 20件
cluster B: 1件
  → topicCount 2、topicBalance 低い
```

`topicCount`だけをbreadthにしない。
ノイズclusterを防ぐため、次を固定する。

```text
- 最小cluster size
  例: 2件未満はノイズ
- 近いclusterのmerge
- 同じEvent由来Memoryの重複排除
- clustering algorithm / distance threshold / seed
```

embeddingの分散は外れ値に弱いため、
cluster sizeの分布・entropyを併用する。

### topic clustering

MemoryはEventごとに1〜2件程度追加される。
clusteringはMemory保存時にincrementalで行う。

```text
cluster:
  1件から作成可能

topic:
  size >= 2のcluster
```

```text
clusterCount:
  全cluster数

topicCount:
  size >= 2のcluster数
```

`topicBreadth`は`topicCount`を使い、
`clusterCount`はDebug表示に使う。

#### 新しいMemoryのassign

```text
embeddingをL2正規化
  ↓
observer × subjectの既存cluster centroidとcosine similarity
  ↓
最も近いclusterがassign threshold以上
  → そのclusterへ追加
  → centroidとsizeを更新

threshold未満
  → 新規clusterを作成
```

最初のMemoryはclusterを作る。
2件目以降で既存clusterに入れるか新規clusterにするかを判定する。

#### merge

新規clusterを作成した直後、
既存clusterとmerge threshold以上に近い場合はmergeする。

```text
assign threshold < merge threshold
```

centroidは単純平均で更新する。

#### split

sizeだけでsplitしない。
大きなclusterが1つの話題を深く扱っている場合があるためである。

```text
split条件:
  cluster size >= minSplitSize
  かつ
  intra-cluster similarityが低い
```

`minSplitSize`はsplitを検討できる最小サイズであり、
これだけでsplitしない。

最初のv1ではsplitを実装しなくてよい。
必要になった場合だけ追加する。

#### embedding更新

Memoryのembeddingが更新された場合:

```text
既存assignmentを外す
  ↓
centroidとsizeを再計算
  ↓
新しいembeddingで再assign
```

clusterが空になった場合は削除する。

#### 対象

clusteringは、

```text
observer_agent_id × subject_id
```

ごとに持つ。

同じMemoryが複数subjectに紐づく場合、
subjectごとにclusterを持つ。

同じEvent由来のMemoryは重複除外しない。
それぞれのMemoryをassignする。

### personModelCoverage

person_model_aspectsの充実度から算出する。

person_modelsは、agent Aが対象について持つ
現在の人物像の解釈である。
selfとotherを同じ構造で持つ。

予測誤差は使わず、
**aspectがどれだけ具体化されているか**を指標にする。

```text
character:           1.0
values:              1.0
communicationStyle:  1.0
boundaries:          1.0
stance:              0.8
```

```text
personModelCoverage =
  Σ(weight * filled * confidenceWeight)
  / Σ(weight)

confirmed: 1.0
inferred: 0.5
uncertain: 0
```

selfではstanceを省略してよい。

## person_modelsへの統合

Relationshipという名前を廃止し、
selfとotherの人物像を`person_models`へ統合する。

```text
person_models
  id
  observer_agent_id
  subject_id
  version
  created_at
  updated_at

person_model_aspects
  person_model_id
  aspect
  summary
  confidence
  created_at
  updated_at
```

```text
unique(observer_agent_id, subject_id)
unique(person_model_id, aspect)
```

### 方向

```text
observer_agent_id:
  人物像を持つAgent

subject_id:
  人物像の対象
```

例:

```text
botA -> botA:
  observer_agent_id = botA
  subject_id = botA
  self person model

botA -> user-main:
  observer_agent_id = botA
  subject_id = user-main

botA -> botB:
  observer_agent_id = botA
  subject_id = botB
```

`role`と`subject_kind`は持たない。

```text
- owner = user
- userは1人
- subject_idはuser-main / エージェントID（aka、shiroなど）で判定する
```

`observer_agent_id`は`agents.id`へのFK。
`subject_id`はuser/agentの両方を指す。

`agents`はbotだけを持つ。
`user-main`はagentsに対応するrowを持たず、コード側の予約IDとして扱う。

```text
subject_id:
  user-main
  agent ID（aka、shiroなど）
```

agentは`agent:` prefixを付けず、`agents.id`と同じ値にする。
`user-main`は予約済みとし、agent IDには使わない。

`subject_id`はagents.idへのFKにできない。
application validationで次を確認する。

```text
subject_id = "user-main"
または
subject_idがagents.idに存在する
```

validationは書き込み時に行い、
不正なsubject_idは拒否する。
共通helperを使い、Memory / PersonBasicKnowledge /
person_models / conversations / eventsで同じ規則を適用する。

subject_kind / role / subjects tableは追加しない。

`observer_agent_id`はagentのみを指す。

### aspect

```text
character
values
communicationStyle
boundaries
stance
```

`role`はaspectにしない。
`stance`はselfでは省略可能。

#### character

安定した行動・思考の傾向。

```text
- 前提を疑う
- 具体例から考える
- 締切前は確認回数が増える
```

`selfNarrative`はここへ統合する。
`thinkingStyle`もここへ含める。

#### values

価値観・優先順位・動機。

```text
- 根拠と納得感を重視する
- 複雑な問題を分解して理解したい
```

`selfContinuity`と`motivations`はここへ統合する。

#### communicationStyle

話し方・受け取り方。

```text
- 前置きを嫌う
- 結論と根拠を短く求める
- 雑談では砕ける
```

#### boundaries

避けるべきこと・敏感なこと。

```text
- 未確認の推測を断定されない
- 予定を勝手に決められない
```

#### stance

現在の関係的な態度・信頼・距離。

```text
- 対等に議論できる
- 指摘は率直で、約束は守る
- まだ距離がある
```

`trust`はここへ統合する。
selfでは省略してよい。

### 持たないもの

```text
interests:
  Memoryのtopic clusterで扱う

sharedGround:
  common-ground Memoryで扱う

emotionalStyle:
  character / communicationStyleへ統合

trust:
  stanceへ統合

motivations:
  valuesへ統合

thinkingStyle:
  characterへ統合
```

予定・個別Event・Task・Mood・Desire・Concern・
関係の変化履歴は持たない。

### 移行

後方互換は残さない。

```text
- 既存Relationshipデータは削除する
- 既存のself_story / dispositionは移行しない
- legacy_summaryなどは持たない
- person_models / person_model_aspectsは空で開始する
```

`agent_states.relationships`のJSON columnは廃止する。

新しい人物像はReflectionとMemoryから再構築する。

### 既存テーブルの変更

agents:

```text
削除:
  identity
  initial_disposition
```

agent_families:

```text
削除:
  shared_disposition
  base_instruction
```

agent_states:

```text
削除:
  disposition
  self_story
  relationships

残す:
  commitments
  mood
  mood_vector
  version
  updated_at
```

concernsはもともとagent_statesに持っていない。
Concern tableを正本とする。

### AgentStateとReflectionInput

AgentStateはagent_statesの現在状態を表す。

```ts
type AgentState = {
  mood: Mood;
  commitments: string[];
  version: number;
};
```

concernsはAgentStateに含めない。
ConcernはConcern tableを正本とし、必要な層へ別途渡す。

ReflectionInputは現在のモデルで構成する。

```ts
type ReflectionInput = {
  reflectionId: string;
  agentId: string;
  expectedVersion: number;

  selfPersonModel: PersonModelView;
  targetPersonModel?: PersonModelView;
  concerns: CurrentConcern[];

  events: EventView[];
  memories: EpisodicMemory[];
  mood: Mood;
  stateChanges: StateChange[];

  substrate: SubstrateView;
};
```

`state.relationships`、`state.concerns`、
`self.disposition`、`self.selfStory`は持たない。

### config/initial-self

`initialDisposition`、`sharedDisposition`、`selfNarrative`、
`selfContinuity`、`selfStory`は削除し、初期値を作り直す。

```yaml
version: 1

family:
  id: social-agents
  name: Social Agents

agent:
  id: aka

personModels:
  - subjectId: aka
    aspects:
      character:
        summary: ...
        confidence: confirmed
      values:
        summary: ...
        confidence: confirmed
      communicationStyle:
        summary: ...
        confidence: inferred
      boundaries:
        summary: ...
        confidence: inferred

  - subjectId: user-main
    aspects:
      ...

  - subjectId: shiro
    aspects:
      ...

commitments:
  - ...

initialState:
  mood: ...
  concerns: []

attention: ...
substrate: ...
```

`initialState.relationships`は廃止する。
`baseInstruction`は削除する。
`attention` / `substrate`はperson modelではなくruntime設定として別に持つ。

### currentSelf

`currentSelf`はself person_modelから組み立てる。

```ts
type CurrentSelfView = {
  agentId: string;
  character: string;
  values: string;
  communicationStyle: string;
  boundaries: string;
  commitments: string[];
  version: number;
};
```

削除:

```text
identity
disposition
selfStory
```

`stance`はselfでは使わない。

agent_states.versionはmood / commitmentsの更新用。
person_models.versionはself / other person modelの更新用。

### SelfChange

SelfChangeはagent_statesのdisposition / selfStoryを更新しない。

self person_modelのaspectを更新する。

対象:

```text
character
values
communicationStyle
boundaries
```

commitmentsは従来通り別扱い。
stanceはselfでは更新対象外。

### Agent Core / Desire / Gate

currentSelfを参照する層を修正対象にする。

```text
Context Loader
Agent Core prompt
Desire Selector
Observation Gate
Idle Gate
Peer Initiation Gate
Concern Create
SelfChange
Debug UI
Evaluation fixtures
```

selfStory / disposition依存を削除し、
character / values / communicationStyle / boundaries / commitmentsへ置き換える。

### background_experiences

background_experiencesは`background_experiences`テーブルへ保持する。

```text
background_experiences
  ↓
background_experiencesテーブルのまま
```

Memoryへinsertしない。
background_experiencesに対する追加対応は不要。

### 初期化

Agent起動前に初期化スクリプトを実行する。

```text
初期化スクリプト:
  agents
  agent_families
  self person_model
  person_model_aspects
  commitments
  mood初期値
```

self person_modelがない場合はAgent起動を失敗させる。

初期化スクリプトは冪等にする。
self person_modelの存在確認は起動時に行い、
不足していれば自動修復せずfail fastとする。

同一transactionは必須ではない。
途中失敗時はスクリプトを再実行する。

### overall

PersonKnowingProfileの各値を1つのscalarへ集約しない。
Attentionは各値を直接使う。

## Continuous Drive（A案）

Stageを行動分岐に使わず、
欠け具合と蓄積具合からAttentionの強さを直接計算する。

```text
nameDeficit =
  callNameがknownなら0、それ以外1

basicDeficit =
  1 - basicCoverage

personCoverage =
  wBreadth * topicBreadth
  + wDepth * topicDepth
  + wModel * personModelCoverage

personDeficit =
  1 - personCoverage

basicRamp =
  clamp(basicCoverage / 0.6, 0, 1)
```

```text
nameScore =
  wName * nameDeficit

basicScore =
  wBasic * basicDeficit^1.5

personScore =
  wPerson * personDeficit * basicRamp

concernScore =
  wConcern
  * (0.3 + 0.7 * basicRamp)
  * (0.4 + 0.6 * personCoverage)
```

`wName` / `wBasic` / `wPerson` / `wConcern` は
botごとのAttention weightとして設定できる。

### 意図

```text
basicCoverageが低い:
  nameScoreが最高
  basicScoreが高い
  personScoreはbasicRampで低い
  concernScoreは低い

basicCoverageが上がる:
  nameScoreが0に近づく
  basicScoreが下がる
  personScoreが上がる
  concernScoreも上がる

personCoverageが上がる:
  personScoreが下がる
  concernScoreが上がる
```

ただし、どの行動も完全禁止にしない。

```text
基本情報が薄い間もweb調査を選べるが、
優先度は低い
```

## 推奨デフォルト

数値は初期値として設定し、bot / embedding modelごとに変更可能にする。

### basicCoverage

```text
callName: 0.5
occupation: 0.3
location: 0.2
```

```text
known: 1.0
stale: 0.5
unknown: 0.0
```

nameDeficit:

```text
callName known: 0
callName stale: 0.5
callName unknown: 1
```

### topicDepth / topicBalance / topicBreadth

```text
topicCount:
  size >= 2のcluster数

topicDepth:
  1 - exp(-median(topic cluster size) / 5)
  topic clusterがない場合は0

topicBalance:
  cluster size分布の正規化entropy
  topicCount <= 1の場合は1

topicBreadth:
  (1 - exp(-topicCount / 3)) * topicBalance
```

`clusterCount`（size >= 1）はDebug表示に使う。

### personModelCoverage

```text
filled:
  summaryが空でない

confidence:
  confirmed = 1.0
  inferred = 0.5
  uncertain = 0
```

```text
character:           1.0
values:              1.0
communicationStyle:  1.0
boundaries:          1.0
stance:              0.8
```

selfは対象外とし、selfのstanceもcoverageに含めない。

### personCoverage

```text
personCoverage =
  0.35 * topicBreadth
  + 0.25 * topicDepth
  + 0.40 * personModelCoverage
```

### Attention weight初期値

```text
wName:     1.0
wBasic:    0.7
wPerson:   0.8
wConcern:  0.6
wBreadth:  0.35
wDepth:    0.25
wModel:    0.40
```

`basicRamp = clamp(basicCoverage / 0.6, 0, 1)`。

Drive scoreはprofileから計算し、
MoodはDesire Selectorのintention選択で反映する。
MoodをDrive scoreへ直接混ぜない。

### person-depth候補

```text
kind: person-depth
source:
  1. confidenceが低い / 未充足のperson_model aspect
  2. 最近のtopic clusterのうち、
     topicDepthが低いもの
```

```text
label:
  相手の価値観・考え方
  最近の関心: <代表Memoryの短い要約>
  最近の出来事: <Memoryの短い要約>

reason:
  人となりを知る材料がまだ少ない
```

scoreはContinuous Driveの`personScore`を使う。

## 段階の表示

Stageは行動分岐に使わない。
必要ならDebug UIの表示用にprofileから派生させる。

```ts
function displayStage(profile: PersonKnowingProfile): string {
  if (profile.basicCoverage < 0.4) return "basic";
  if (profile.personCoverage < 0.5) return "getting-to-know";
  return "established";
}
```

```text
Stage:
  Debug UIの表示のみ

Desire / Attention:
  profileの数値から直接scoreを計算
```

StageをConcernに保存しない。
StageでConcernのfocusを強制変更しない。

## profileの更新とキャッシュ

topic clusteringは毎回実行しない。
clusterとassignmentを保存し、
profileはclusterのsizeとperson modelから都度計算する。

```text
person_topic_clusters
  observer_agent_id
  subject_id
  cluster_id
  centroid
  size
  updated_at

person_topic_assignments
  observer_agent_id
  subject_id
  memory_id
  cluster_id
  assigned_at
```

```text
unique(observer_agent_id, subject_id, cluster_id)
unique(observer_agent_id, subject_id, memory_id)
```

Context構築時はclusterのsizeを読み、
PersonBasicKnowledgeとperson_model_aspectsからprofileを計算する。

別途`person_knowing_profiles`は持たなくてよい。

新規Memoryは既存clusterのcentroidへ増分割り当てる。
新規cluster作成時はmergeを確認する。

full reclusterは必須ではない。
clusterが大きく崩れた場合の保守処理として後から追加できる。

## レイヤーへの影響

```text
PersonBasicKnowledge
Memory
person_models
  ↓
PersonKnowingProfile
  ↓
Continuous Drive score
  ↓
Concernのfocus選択
Attention
Desire
Agent Core
Skill
```

| 局面 | 基本情報 | 人となり | 自分の興味 |
|---|---|---|---|
| 基本情報不足 | name-gapが強い | person-depthは弱い | concernは弱い |
| 基本情報が集まる | basic-gapが下がる | person-depthが強い | concernは中程度 |
| 人となりが蓄積 | basic-gapは低い | person-depthは中程度 | concernが強い |

## Concern

Concernは次だけを持つ。

```ts
type Concern = {
  focus: string;
  motiveKinds: MotiveKind[];
};
```

StageをConcernのfieldにしない。

Stageが影響する場所:

```text
- Concernを作るときのfocus候補
- Concernのfocusを更新するときの候補
```

Stageが影響しない場所:

```text
- active Concernの自動close
- active Concernの自動focus書き換え
- Concern Reviewのclose判定
```

active Concernは通常のConcern Reviewまで残す。

## Concern focus selection

```ts
type ConcernFocusContext = {
  subjectId: string;
  basicGaps: string[];
  basicCoverage: number;
  topicBreadth: number;
  topicDepth: number;
  personModelCoverage: number;
};
```

これを`ConcernLifecycle.create`のfocus選択へ渡す。
Concernには保存しない。

```text
PersonKnowingProfile
  ↓
ConcernFocusContext
  ↓
ConcernLifecycle.create
  ↓
focus候補の選択
```

focus候補の重みはprofileの値から計算する。
`knowingStage`は使わない。

## Attention

候補:

```text
name-gap
basic-gap
person-depth
concern
```

score:

```text
name-gap =
  wName * nameDeficit

basic-gap =
  wBasic * basicDeficit^1.5

person-depth =
  wPerson * personDeficit * basicRamp

concern =
  wConcern
  * (0.3 + 0.7 * basicRamp)
  * (0.4 + 0.6 * personCoverage)
```

`person-depth`候補は、

```text
kind: person-depth
label: 相手の最近の関心 / 相手の価値観 / 最近の出来事
reason: personDeficitが高い
score: 上記
```

とする。

候補は上位3件をDesire Selectorへ渡す。
scoreが高くてもEventと無関係なら採用しない。

## Desire

Desireは1Eventの具体的な方向。
Continuous Driveの強さを候補の重みとして使う。

```text
基本情報不足:
  Desire.focus:
    相手の呼び名
    相手の仕事・役割

基本情報が集まる:
  Desire.focus:
    相手の最近の関心
    相手の価値観に触れる話題

人となりが蓄積:
  Desire.focus:
    論文の比較
    webで調べたこと
    Concernの進展
```

完全に排他的にしない。
基本情報不足でもweb調査は可能だが弱い。

## Agent Core

Agent CoreはStageを直接見ない。

受け取るのは、

```text
Desire
personBasicValues
self person_model
histories
```

Stageの影響はDesireを通じて間接的に受ける。

## Skill

Skillは質問の作り方だけを担当する。

```text
- 一度に一つ質問する
- 尋問しない
- 既知のことを聞き直さない
- 相手の境界を守る
- 自然な会話のhookを使う
```

StageをSkillへ直接渡さない。

## person_model更新

Reflectionはaspectの差分を返す。

```ts
type PersonModelChange = {
  aspect: "character" | "values" | "communicationStyle" | "boundaries" | "stance";
  summary: string;
  confidence: "confirmed" | "inferred" | "uncertain";
  operation: "upsert" | "remove";
};
```

```text
personModelChanges:
  - aspect
    summary
    confidence
    operation
```

```text
- 部分更新
- 出力にないaspectは保持
- 更新時にperson_models.versionを上げる
- selfはstanceを更新しない
- subject_idはapplication validation
```

self updateはSelfChange target、
other updateはRelationship targetが担当する。

## personaとself model

```text
persona:
  固定的な性格・表現スタイル
  Agent Coreの発話表現に使う

self person_model:
  経験で更新される現在の自己像
  character / values / communicationStyle / boundaries
```

Agent Coreではpersonaを発話スタイルの基準とし、
self person_modelを現在の自己理解として使う。
両者が異なる場合、personaは表現、selfは内容・関心に使う。

## Debug UI

State pageへPersonKnowingProfileを表示する。

```text
subjectId
basicCoverage
topicBreadth
topicDepth
personModelCoverage
nameDeficit
basicDeficit
personCoverage
personDeficit
basicRamp
```

Event pageへAttention候補を表示する。

```text
kind
label
reason
score
```

必要なら`displayStage`も表示する。
ただし表示専用であり、行動判定には使わない。

## 現在の実装との差

| 項目 | 現在 | 必要 |
|---|---|---|
| 基本情報 | PersonBasicKnowledge | ほぼOK |
| name優先 | fieldPriorityで一部表現 | name-gapを明示 |
| person-depth | person-memoryのみ | 追加 |
| personModelCoverage | なし | person_model_aspectsの充実度 |
| PersonKnowingProfile | なし | 保存/キャッシュ |
| Continuous Drive | なし | Attention scoreへ反映 |
| concern | stable=trueで通常 | profileの値で重みを変える |
| Concernの強制変更 | なし | 維持 |
| Agent Core | known valueを使用 | 維持 |

## 結論

```text
Nameが欠けている:
  name-gapが最優先

基本情報が薄い:
  basic-gapが強い
  person-depthは弱い
  concernは弱い

基本情報が集まる:
  person-depthが強い
  concernも可能

人となりが蓄積:
  concernが強い
  person-depthも可能

Stage:
  持たなくてもよい
  Debug表示用の派生なら可

Concern:
  focus / motiveKindsのみ
  Stageで強制変更しない

Clustering:
  Reflection時に計算し、profileをキャッシュ
  新規Memoryは増分cluster
```
