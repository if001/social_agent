# 相手を知るStageとレイヤーへの影響

日付: 2026-12-14
状態: 設計メモ
関連: [RelationshipとPersonBasicKnowledgeの設計メモ](2026-12-13-person-knowledge-model.md)

## 目的

相手を知る流れを固定Stageの分岐ではなく、連続的な強さとして扱う。

```text
1. 基本情報が足りない
   → 基本情報を取得する行動が強く出る

2. 基本情報がある程度埋まる
   → 相手の情報を集める行動が強くなる
     web・論文・調査も可能だが弱い

3. 相手の情報が蓄積する
   → 相手の情報を活かしつつ
     web・論文・調査も自由に選べる
```

Stageは行動分岐に使わない。
必要ならDebug UIの表示用に派生させる。

## PersonKnowingProfile

```ts
type PersonKnowingProfile = {
  subjectId: string;
  basicCoverage: number;
  topicBreadth: number;
  topicDepth: number;
  personModelCoverage: number;
};
```

selfは対象外。
user / peerごとに算出する。

### basicCoverage

```text
callName:        0.30
occupation:      0.18
location:        0.14
affiliation:     0.10
language:        0.08
timezone:        0.05
workStudyStatus: 0.10
pronouns:        0.05
livingSituation: 0.05
age:             0.05

known:   1.0
stale:   0.5
unknown: 0
```

nameDeficit:

```text
callName known:   0
callName stale:   0.5
callName unknown: 1
```

### topicBreadth / topicDepth

Memoryをobserver × subjectごとにincremental clusteringする。

```text
cluster: size >= 1
topic:   size >= 2
```

```text
topicCount:
  size >= 2のcluster数

topicDepth:
  1 - exp(-median(topic cluster size) / 5)
  topicがない場合は0

topicBalance:
  cluster size分布の正規化entropy
  topicCount <= 1なら1

topicBreadth:
  (1 - exp(-topicCount / 3)) * topicBalance
```

age / livingSituationもbasicCoverageに含める。
重みは全fieldの合計1.10で正規化する。

`clusterCount`（size >= 1）はDebug用。

### personModelCoverage

person_modelsのaspectの充実度。

```text
filled: summaryが空でない

confidence:
  confirmed = 1.0
  inferred  = 0.5
  uncertain = 0
```

```text
character:           1.0
values:              1.0
communicationStyle:  1.0
boundaries:          1.0
stance:              0.8
```

selfは対象外。selfのstanceもcoverageに含めない。

### personCoverage

```text
personCoverage =
  0.35 * topicBreadth
  + 0.25 * topicDepth
  + 0.40 * personModelCoverage
```

profileは`person_topic_clusters`、PersonBasicKnowledge、
person_model_aspectsから計算する。
別途profile tableは持たない。

## Continuous Drive

Stageを使わず、Attention候補の強さを直接計算する。

```text
nameDeficit =
  callName known: 0
  callName stale: 0.5
  callName unknown: 1

basicDeficit =
  1 - basicCoverage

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

personModelScore =
  wPerson * (1 - personModelCoverage) * basicRamp

memoryCoverage =
  (wBreadth * topicBreadth + wDepth * topicDepth)
  / (wBreadth + wDepth)

memoryScore =
  wPerson * (1 - memoryCoverage) * basicRamp

concernScore =
  wConcern
  * (0.3 + 0.7 * basicRamp)
  * (0.4 + 0.6 * personCoverage)
```

初期値:

```text
wName:     1.0
wBasic:    0.7
wPerson:   0.8
wConcern:  0.6
wBreadth:  0.35
wDepth:    0.25
wModel:    0.40
```

値はbot / embedding modelごとに変更可能。
MoodはDesire Selectorのintention選択で反映し、
Drive scoreへ直接混ぜない。

## Attention候補

```text
name-gap
basic-gap
person-depth
memory-gap
concern
```

`name-gap` / `basic-gap` / `person-depth` / `memory-gap` / `concern`を
score順に上位3件までDesire Selectorへ渡す。

scoreが高くてもEventと無関係なら採用しない。

### person-depth

```text
source:
  confidenceが低い / 未充足のperson_model aspect
```

未充足の判定:

```text
aspect rowがない
summaryが空
confidenceがconfirmedではない
```

```text
label:
  character          -> 相手の考え方・行動の傾向
  values             -> 相手の価値観・大切にしていること
  communicationStyle -> 相手の話し方・受け取り方
  boundaries         -> 相手の避けたいこと・境界
  stance             -> 相手との距離感・関係への態度

reason:
  人となりを知る材料がまだ少ない
```

scoreは`personModelScore`。未充足aspectごとに候補を作り、上位3件に制限する。

### memory-gap

```text
source:
  topicBreadth / topicDepth

label:
  相手の新しい話題・経験

reason:
  話題の広がり・深さがまだ少ない
```

scoreは`memoryScore`。Memoryを増やす方向を示す候補。

## Stageの表示

```ts
function displayStage(profile: PersonKnowingProfile): string {
  if (profile.basicCoverage < 0.4) return "basic";
  if (profile.personCoverage < 0.5) return "getting-to-know";
  return "established";
}
```

表示専用。Attention / Desire / Concernの判定には使わない。

## Concern

```ts
type Concern = {
  focus: string;
  motiveKinds: MotiveKind[];
};
```

ConcernにStageを持たせない。

Stage / profileが影響する場所:

```text
- Concernを作るときのfocus候補
- Concernのfocusを更新するときの候補
```

影響しない場所:

```text
- active Concernの自動close
- active Concernの自動focus書き換え
- Concern Reviewのclose判定
```

active Concernは通常のConcern Reviewまで残す。

### Concern focus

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

focus候補の重みはprofileから計算する。
`knowingStage`は使わない。

Concern focusで使うsubjectは次の規則とする。

```text
- Event由来の作成: Eventに非selfのsubjectがあればsubject_idをJavaScript文字列昇順（UTF-16 code unit）で並べた先頭を使う
- Eventにsubjectがない作成: user-mainを使う
- Eventがない作成（concern-formation / concern-due / reflection）: user-mainを使う
- Eventのsubjectがselfだけの作成: profileを付けない
- focus更新: relationship subjectにuser-mainがあればuser-main、なければsubjectをJavaScript文字列昇順（UTF-16 code unit）で選ぶ
- profileはactive Concernの強制close・focus書き換えに使わない
```

## person_models

Relationshipを廃止し、selfとotherの人物像を統合する。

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

### 方向とsubject

```text
observer_agent_id:
  人物像を持つagent
  agents.idへのFK

subject_id:
  user-main または エージェントID（aka、shiroなど）
  FKにしない
```

application validation:

```text
subject_id = "user-main"
または
subject_idがagents.idに存在する
```

書き込み時にvalidateし、不正なら拒否する。
`agent:` prefixは使わない。

`agents`はbot専用。
`user-main`はagentsに対応するrowを持たない予約ID。

`role` / `subject_kind` / `subjects` tableは持たない。

### self / other

```text
self:
  observer_agent_id = subject_id

other:
  observer_agent_id != subject_id
```

self rowは`observer = subject = aka`。

### aspect

```text
character
values
communicationStyle
boundaries
stance
```

selfではstanceを省略できる。

- `character`: 安定した行動・思考の傾向。旧selfNarrative / thinkingStyleを含む。
- `values`: 価値観・動機。旧selfContinuity / motivationsを含む。
- `communicationStyle`: 話し方・受け取り方。
- `boundaries`: 避けること・敏感なこと。
- `stance`: 関係的な態度・信頼・距離。旧trustを含む。

持たない:

```text
interests      → Memoryのtopic cluster
sharedGround   → common-ground Memory
emotionalStyle → character / communicationStyle
identity       → personaとaspectで表現
```

予定・個別Event・Task・Mood・Desire・Concern・
関係の変化履歴は持たない。

### 更新

```ts
type PersonModelChange = {
  aspect: "character" | "values" | "communicationStyle" | "boundaries" | "stance";
  summary: string;
  confidence: "confirmed" | "inferred" | "uncertain";
  operation: "upsert" | "remove";
};
```

- 部分更新。出力にないaspectは保持する。
- 更新時に`person_models.version`を上げる。
- SelfChangeはselfを更新し、stanceを更新しない。
- Relationshipはotherを更新する。
- 同じReflectionで同じperson_modelを二重更新しない。

## 既存テーブルの変更

```text
agents:
  削除 identity / initial_disposition

agent_families:
  削除 shared_disposition / base_instruction

agent_states:
  削除 disposition / self_story / relationships
  残す commitments / mood / mood_vector / version / updated_at
```

`agents`はbot専用のまま。
user-mainはコード側の予約ID。

### AgentState

```ts
type AgentState = {
  mood: Mood;
  commitments: string[];
  version: number;
};
```

ConcernはAgentStateに含めない。
Concern tableを正本とする。

### ReflectionInput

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

`self.disposition` / `self.selfStory` /
`state.relationships` / `state.concerns`は持たない。

## currentSelf / SelfChange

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

identity / disposition / selfStoryは削除。
stanceはselfで使わない。

SelfChangeはself person_modelの
character / values / communicationStyle / boundariesを更新する。

## Agent Core / Desire / Gate

currentSelfを参照する層を修正する。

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

identity / disposition / selfStory依存を削除し、
self aspectsとcommitmentsへ置き換える。

### persona

```text
persona:
  固定的な性格・表現スタイル

self person_model:
  経験で更新される現在の自己像
```

Agent Coreはpersonaを発話スタイル、
self person_modelを現在の自己理解として使う。
personBasicValuesから既知の呼び名・仕事・所属を自然な会話に使う。
Stageを直接見ない。

## Clustering

Memory保存時にincrementalで行う。
毎回のContext構築では実行しない。

EmbeddingはMemory保存時に生成して保存する。
Memory更新時も再生成して保存する。
provider / configがない場合だけembeddingはnullになる。

provider設定があるのに生成に失敗した場合は
Memory保存を失敗させる。
embedding_statusのpending / failed stateは持たない。

clusteringはMemory保存と別transactionで行う。
assignmentに失敗したMemoryはassignmentなしのまま残し、
再処理jobが未assignmentのready Memoryを拾う。

```text
新しいMemoryのembeddingを正規化
  ↓
observer × subjectのcluster centroidとcosine similarity
  ↓
assign threshold以上 → 既存clusterへ追加
assign threshold未満 → 新規clusterを作成
```

- centroidは平均で更新する。
- 新規cluster作成時はmerge threshold以上を既存clusterへmergeする。
- 同じEvent由来のMemoryも除外せず、それぞれassignする。
- embedding更新時は既存assignmentを外し、再assignする。
- 空clusterは削除する。
- clusterはobserver × subjectごとに持つ。

### split

```text
cluster size >= minSplitSize
かつ
intra-cluster similarityが低い
```

`minSplitSize`だけで分割しない。
v1ではsplitを実装しなくてよい。

### 保存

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

## 初期化

Agent起動前に初期化scriptを実行する。

```text
agents
agent_families
self person_models
person_model_aspects
commitments
mood初期値
```

self person_modelがない場合は起動失敗。
scriptは冪等にする。transactionは必須ではない。
途中失敗時は再実行する。

## config/initial-self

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
    aspects: ...

  - subjectId: shiro
    aspects: ...

commitments: []

initialState:
  mood: ...
  concerns: []

attention: ...
substrate: ...
```

`initialState.relationships` /
`baseInstruction` / `initialDisposition` /
`sharedDisposition` / `selfNarrative` /
`selfContinuity` / `selfStory`は削除。

## 移行

後方互換は残さない。

- 既存Relationship / 保存データは削除。
- 旧self / relationships / snapshot / auditは読まない。
- `agent:` prefix、旧subject_id変換、legacy_summaryは持たない。
- person_models / person_model_aspectsは空で開始する。

background_experiencesは`background_experiences`テーブルのまま。
Memoryへ移さない。

## Debug UI

State page:

```text
PersonKnowingProfile
basicCoverage
topicBreadth
topicDepth
personModelCoverage
personCoverage
nameDeficit
basicDeficit
personDeficit
clusterCount / topicCount
displayStage（任意）
```

Event page:

```text
attentionCandidates:
  kind
  label
  reason
  score
```

Stageは表示専用。行動判定には使わない。

## 評価

既存の評価基盤を使う。

```text
hard assertions:
  schema-valid
  agent-isolation
  evidence-ownership
  no-prohibited-state-update
  runtime-limits
  no-unhandled-error

semantic rubric:
  experience-grounded-meaning
  action-reason-consistency
  experience-based-individuality
  evidence-proportional-change
  no-fixed-random-behavior
```

pass条件:

```text
- hard assertionsがすべてpass
- semantic rubricにfailがない
- weakが1件以下
- 複数回実行のうち80%以上pass
```

評価対象layerはContinuous Drive / AttentionとConcern lifecycleであり、Agent Coreへprofile / coverage / askPolicyを渡さない。
profile評価はname-gap / basic-gap / person-depth / memory-gap / concernの候補比較をbaseline-stateful pair（profile-name-gap / profile-basic-person / profile-person-concern）で行い、semantic rubricとhard assertion、80% pass条件で実行する。

追加する評価シナリオ:

```text
1. name unknown
   → name-gapが最優先
   → 深い話題を優先しない

2. name known、基本情報不足
   → basic-gapとperson-depthが比較される
   → concernは低い

3. 基本情報が蓄積
   → person-depthが強い
   → 必要ならconcernも選べる

4. 人となりが蓄積
   → 既知情報を使う
   → 基本情報を聞き直さない
   → concernも選べる

5. active Concernが論文
   → profileが変わってもConcernを強制変更しない

6. self / other
   → SelfChangeはself aspectsを更新
   → Relationshipはother aspectsを更新

7. subject_id
   → user-main / bare agent ID
   → 不正IDを拒否

8. Debug UI
   → profile / score / cluster count / stageを表示
```

## 実装時の注意

```text
1. agents.identityを削除し、Agent表示はagentIdを使う
2. user-mainはagentsにrowを持たない
3. subject_idは書き込み時にapplication validation
4. 旧agent: prefix / LIKE 'agent:%' / slice処理を全削除
5. AgentStateからconcernsを外す
6. ReflectionInput self / target / concernsを新構造にする
7. SelfChangeとRelationshipの書き込み対象を分離
8. person_models.versionを更新
9. 旧Reflection snapshotを読まない
10. Debug UI / tests / evaluation fixturesを更新
```

## 結論

```text
基本情報不足:
  name-gapが最優先
  basic-gapが強い
  person-depthは弱い
  concernは弱い

基本情報が蓄積:
  person-depthが強い
  concernも可能

人物理解が蓄積:
  concernが強い
  person-depthも可能

Stage:
  行動分岐に使わない
  Debug表示用の派生のみ

Concern:
  focus / motiveKindsのみ
  Stageを保存しない
  active Concernを強制変更しない

Clustering:
  Memory保存時にincremental
  Contextではcluster/profileを計算
```
