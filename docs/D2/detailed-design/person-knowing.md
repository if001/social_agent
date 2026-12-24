# 相手を知る段階と情報収集の設計

- DD-02（FR-90, FR-94, FR-97）：PersonKnowingProfileのcoverageと不足項目を計算し、Continuous Drive、AttentionCandidate、Desire Selector、情報収集の処理順序へ渡す。

## 要件との関係

- FR-90、FR-94、FR-97

会話と人物知識の設計は[person-knowledge.md](../design/person-knowledge.md)を参照する。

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
  未充足のperson_model aspect
```

未充足の判定:

```text
aspect rowがない
summaryが空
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
`persona.communication`は固定の言語・一人称・口調・応答スタイル・禁止表現を定める。
`self.communicationStyle`は経験で更新される受け取り方・解釈の傾向を書き、出力の口調・一人称・応答手順を書かない。
`self.boundaries`は本人が嫌うこと・避けたいこと・敏感なことを書き、personaの禁止表現を重複させない。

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
      values:
        summary: ...
      communicationStyle:
        summary: ...
      boundaries:
        summary: ...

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

self person_modelには`character`、`values`、`communicationStyle`、`boundaries`を置く。selfの`stance`は省略できる。`character`には感情の動きやすさを含む安定した行動・思考の傾向を書き、具体的な好きなものはMemoryのtopic clusterへ置く。嫌いなもの・避けたいこと・敏感なことは`boundaries`へ書く。まだ知らないparticipantのaspectは省略し、`character`に「まだよく知らない」と書く。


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


## 情報収集の処理フロー

### 用語と保存先

| 名前 | 保存先 | 内容 |
|---|---|---|
| PersonBasicKnowledge | `person_basic_knowledge` | 相手の基本情報。agentId × subjectId × fieldごとにstatusとvalueを持つ |
| person_model | `person_models` / `person_model_aspects` | observerがsubjectについて持つ人物像。selfとotherを同じ構造で保存する |
| Memory | `memories` / `memory_subjects` | Eventから作られた経験・知識。subjectとembeddingを持つ |
| topic cluster | `person_topic_clusters` / `person_topic_assignments` | MemoryのembeddingをobserverAgentId × subjectIdごとにまとめたクラスタ |
| PersonKnowingProfile | tableなし | 対象subjectがある場合、上記の保存データからContextLoaderが計算する |
| AttentionCandidate | tableなし | Continuous Driveが作る、Desire Selector向けの注意候補 |

`Relationship`は`person_models`へ移した。`AgentState`にはRelationshipを保存しない。`user-main`は`agents`にrowを持たず、person_modelのsubjectとして扱う。

### 全体の処理フロー

```mermaid
flowchart TB
  subgraph Stores["保存するデータ"]
    PBK["person_basic_knowledge"]
    PM["person_models / aspects"]
    MEM["memories"]
    CLS["person_topic_clusters"]
  end

  subgraph Context["Contextを作る"]
    CL["ContextLoader"]
    PKS["PostgresPersonKnowingProfileService.compute"]
    CD["Continuous Drive"]
    AT["AttentionCandidate 上位3件"]
  end

  subgraph Decision["行動を決める"]
    DS["Desire Selector"]
    AC["Agent Core"]
    ACT["Action / Response"]
  end

  subgraph Collect["結果を保存する"]
    EV["Event"]
    REF["Reflection"]
    PB["PersonBasic Reflector"]
    REL["Relationship / Self Reflector"]
    MW["MemoryWriteService"]
    ASG["Topic assignment / merge"]
  end

  PBK --> PKS
  PM --> PKS
  CLS --> PKS
  PBK --> CL
  PM --> CL
  MEM --> CL
  PKS --> CL
  CL --> CD
  CD --> AT
  AT --> DS
  CL --> DS
  DS --> AC
  AC --> ACT
  ACT --> EV
  EV --> REF
  EV --> MW
  MW --> MEM
  MEM --> ASG
  ASG --> CLS
  REF --> PB
  REF --> REL
  REF --> MEM
  PB --> PBK
  REL --> PM
```

ContextLoaderは、対象subjectのPersonBasicKnowledge、person_model、Memory、topic clusterを読み、Desire Selectorへ渡すContextを作る。ContextLoaderは対象subjectのprofileを計算し、Continuous DriveとAttentionCandidateの作成にも使う。

PersonKnowingProfileは、Eventに対象subjectがある場合に計算する。subjectがないEventやselfだけがsubjectのEventではprofileを作らず、name-gap / basic-gap / person-depth / memory-gapのためのperson候補も作らない。Desire SelectorはAttentionCandidate、PersonKnowingProfile、PersonBasicKnowledge、other person_model、Concern、Memory、Eventを確認し、今回のfocusとintentionを決める。Agent CoreはそのDesireを前提にActionまたはResponseを作る。

ActionまたはResponseからEventが作られ、EventからMemoryが作られる。Memoryは更新後にtopic clusterへ割り当てられる。ReflectionはEventとMemoryからPersonBasicKnowledge、self aspect、other aspectを作る。これらの更新が終わると、次のContextLoaderが新しいprofileを計算できる。

### 情報の不足から行動、収集までの循環

```mermaid
flowchart LR
  subgraph Gaps["不足している情報"]
    G1["basicCoverage / nameDeficit"]
    G2["personModelCoverage / 未充足aspect"]
    G3["topicBreadth / topicDepth"]
    G4["active Concernのfocus"]
  end

  subgraph Candidates["AttentionCandidate"]
    S1["name-gap / basic-gap"]
    S2["person-depth"]
    S3["memory-gap"]
    S4["concern（focusがある場合）"]
  end

  subgraph Desire["Desire Selector"]
    D["Eventとの関係を確認し<br/>focusとintentionを選ぶ"]
  end

  subgraph Action["実行"]
    A["Agent CoreがAction / Responseを選ぶ"]
  end

  subgraph Feedback["結果の保存と再計算"]
    EV["Event"]
    MEM["Memory"]
    REF["Reflection"]
    PBK["PersonBasicKnowledge"]
    PM["person_models aspects"]
    CLS["topic cluster"]
    F["PersonKnowingProfile"]
  end

  G1 --> S1 --> D
  G2 --> S2 --> D
  G3 --> S3 --> D
  G4 --> S4 --> D
  D --> A --> EV
  EV -->|"Experience Integration / Memory Reflector"| MEM
  EV --> REF
  REF --> PBK
  REF --> PM
  MEM --> CLS
  PBK --> F
  PM --> F
  CLS --> F
  F --> G1
  F --> G2
  F --> G3
```

この図では、AttentionCandidateがDesireを決めるのではなく、Desire SelectorがEventと照らして候補を選ぶことを示す。scoreが高くてもEventと関係しない候補は採用しない。Concernの作成と終了はConcernLifecycleが扱う。PersonKnowingProfileはactive Concernを強制終了せず、focusも書き換えない。

### 不足の計算

#### basicCoverage

`basicCoverage`は`PersonBasicKnowledge`の10 fieldを重み付きで計算する。呼び名の不足は`callName`の状態から`nameDeficit`として別に計算する。

- 10 fieldは`callName`、`pronouns`、`language`、`timezone`、`location`、`occupation`、`affiliation`、`workStudyStatus`、`livingSituation`、`age`
- fieldの重みは合計1.10で正規化する
- statusが`known`なら1、`stale`なら0.5、`unknown`なら0として重みを合計する
- 未充足fieldは`basicGaps`に含まれる
- `nameDeficit`は`callName`が`known`なら0、`stale`なら0.5、`unknown`なら1

`PersonBasicKnowledge`のfieldは、初期状態ではすべて`unknown`である。

#### personModelCoverageと未充足aspect

`personModelCoverage`は`person_models`のaspectから計算する。

- aspectはcharacter、values、communicationStyle、boundaries、stance
- aspectの重みはstanceを0.8、その他を1.0とする
- self person_modelはprofileの対象から外す

未充足aspectは次のいずれかに当てはまるaspectである。

- aspect rowがない
- summaryが空

未充足aspectは`person-depth`候補のsourceになる。現在の実装では、1 aspectにつき1候補を作り、全体の上位3件に入る候補だけをDesire Selectorへ渡す。

#### topicBreadthとtopicDepth

`topicBreadth`と`topicDepth`はMemoryのtopic clusterから計算する。

- `topicCount`はクラスタサイズが2以上のものを数える
- `topicDepth`はtopicサイズの中央値から計算する
- `topicBalance`はサイズ1を含む全クラスタのサイズ分布からエントロピーを計算する
- `topicBreadth`はtopicCountとtopicBalanceから計算する
- Memoryの保存後に、別のtransactionでcluster assignmentとmergeを行う

`topicBreadth`と`topicDepth`の不足は`memory-gap`候補のsourceになる。Memoryの内容は、会話や出来事から作られる。

### Continuous DriveとAttentionCandidate

`computeContinuousDrive`は次のscoreを計算する。

```text
basicRamp         = clamp(basicCoverage / 0.6, 0, 1)
nameScore         = wName * nameDeficit
basicScore        = wBasic * (1 - basicCoverage)^1.5
personScore       = wPerson * (1 - personCoverage) * basicRamp
personModelScore  = wPerson * (1 - personModelCoverage) * basicRamp
memoryScore       = wPerson * (1 - topicCoverage) * basicRamp
concernScore      = wConcern * (0.3 + 0.7 * basicRamp) * (0.4 + 0.6 * personCoverage)
```

Continuous Driveの`personCoverage`は、AttentionWeightsの`wBreadth`、`wDepth`、`wModel`で`topicBreadth`、`topicDepth`、`personModelCoverage`を重み付けし、0から1へ収めた値である。`PersonKnowingProfileComputation.personCoverage`は0.35、0.25、0.40の固定の重みを使う別の値である。`topicCoverage`は`topicBreadth`と`topicDepth`を`wBreadth`と`wDepth`で重み付けし、0から1へ収めた値である。`wBreadth`と`wDepth`が両方0の場合は1になる。

`buildContinuousDriveCandidates`は、`name-gap`、`basic-gap`、`person-depth`、`memory-gap`をscoreが0より大きい場合に作り、`concern`は`concernFocus`が空でない場合にscoreが0でも作る。候補はscore順に上位3件へ制限する。

| kind | source | labelの例 | score |
|---|---|---|---|
| `name-gap` | `nameDeficit` | 相手の呼び名 | `nameScore` |
| `basic-gap` | 呼び名以外の未確認PersonBasicKnowledge field | 相手の基本情報 | `basicScore` |
| `person-depth` | 未充足person_model aspect | 相手の価値観・大切にしていること | `personModelScore` |
| `memory-gap` | topicBreadth / topicDepthの不足 | 相手の新しい話題・経験 | `memoryScore` |
| `concern` | ContextLoaderが渡すConcern focus | Concernのfocus | `concernScore`（focusがある場合はscore 0でも候補になる） |

`basic-gap`のreasonには呼び名以外の未確認fieldを列挙する。`basicGaps`には`callName`も含まれるが、名前は`name-gap`候補で扱う。`person-depth`はaspectごとに候補を作る。`basicRamp`が小さい間は、person-depthとmemory-gapのscoreも小さくなる。

### モジュールの入力と出力

| モジュール | 入力 | 出力 | 主な保存先・接続先 |
|---|---|---|---|
| `PostgresAgentContextLoader.load` | DomainEvent、agentId、retrieval、AttentionWeights | AgentCoreInput。currentSelf、state、otherPersonModels、PersonBasicKnowledge、PersonKnowingProfile、AttentionCandidate、Memoryを含む | PersonKnowingProfileService、Continuous Drive、AttentionCandidate builder |
| `PostgresPersonKnowingProfileService.compute` | observerAgentId、subjectId | PersonKnowingProfileComputation。profile、basicGaps、nameDeficit、personCoverage、topic数、cluster数を含む | PersonBasicKnowledge、person_models、person_topic_clustersを読む |
| `computeContinuousDrive` | PersonKnowingProfile、nameDeficit、AttentionWeights | 各score、basicRamp、各deficit | ContextLoader |
| `buildContinuousDriveCandidates` | profile、nameDeficit、basicFields、person-depth labels、Concern、AttentionWeights | 上位3件のAttentionCandidate | Desire Selector |
| `DesireSelector.select` | AgentCoreInput。Event、PersonKnowingProfile、PersonBasicKnowledge、otherPersonModels、AttentionCandidate、Concern、Memory、Mood | AgentDesire、desirePolicy、expressionPolicy | Agent Core |
| `AgentCore` | AgentCorePromptView。Event、currentSelf、Desire、desirePolicy、expressionPolicy、persona、personBasicValues、histories、constraints | ActionまたはResponse | Event、Outbox |
| `MemoryWriteService.apply` | MemoryIntent、subject、Event evidence、embedding | MemoryWriteResult、Memory、memory_subject、memory_mutation | Memory保存 |
| `PostgresMemoryTopicAssignmentService` | Memory IDまたはagentId | 割り当て件数 | Memory、person_topic_clusters、person_topic_assignments |
| `PostgresReflectionRepository` | Event、Memory、self、person model target、Concern | Reflection結果。PersonBasicKnowledge、Memory、person_model、Concern、self_change、reflection記録 | PersonBasicKnowledge、memories、person_models、concerns、self_changes |
| `ConcernCreation` / `ConcernLifecycle` | ConcernFocusContext。basicGaps、profile、weights | Concernのfocus候補、active Concernの更新 | Concern |
| Debug UI repository / page | agentId、期間 | profile指標、self/other表示、AttentionCandidate表示 | 表示のみ |
| 評価runner | profile評価scenario | 評価結果とartifact | テストのみ |

### 各データが更新される経路

#### PersonBasicKnowledge

1. Reflectionは、fieldが`unknown`の場合、または`known`でlastConfirmedAtがfieldごとの期限より古い場合に、検索対象のfieldを選ぶ。
2. PersonBasic Reflectorが対象fieldについてMemoryから1件のclaimを返す。
3. `#commitPersonBasicTarget`が`person_basic_knowledge`へ保存する。
4. 次のContextLoaderが`basicCoverage`と`basicGaps`を計算する。

Agent Coreは既知の`personBasicValues`だけを使う。coverageとaskPolicyはDesire Selectorで使い、Agent Coreのprompt viewには渡さない。

#### person_model

- self person_modelはinitial-selfとreflection-selfで更新する。
- other person_modelはinitial-selfとRelationship Reflectorで更新する。
- Relationship Reflectorは対象subjectの他のperson_model aspectを部分更新し、versionを増やす。
- Desire Selector、Observation Gate、Concern作成はotherPersonModelsを読む。
- `person_models`のsubjectが`agent:`形式や不正なIDの場合は保存時に拒否する。
- `user-main`はagentsのrowを持たないが、person_modelのsubjectとして扱う。

#### Memoryとtopic cluster

1. EventからMemoryの作成または更新が行われる。
2. Memoryのembeddingを保存時に準備し、Memoryの列へ保存する。Embedding providerが設定されていない場合は空になる。
3. 保存後に、Memoryをsubjectのtopic clusterへ割り当てる。
4. 割り当て時にclusterの作成、既存clusterへの追加、merge、空clusterの削除を行う。
5. 割り当てに失敗したMemoryは未割り当てのまま残る。後続の未割り当てMemory処理で再試行できる。

現在の実装では、`assignPending`はReflectionのreconciliation処理と`memory:backfill` CLIから呼ばれる。ContextLoaderはtopic clusterを読むだけで、cluster assignmentは行わない。

### 情報収集が進む条件

PersonKnowingProfileは固定の段階ではない。`basicCoverage`、`topicBreadth`、`topicDepth`、`personModelCoverage`の値は連続的に変わる。

既知の情報は、すべての状態で利用できる。たとえば、basicCoverageが低くても、既知のcallNameはDesire SelectorとAgent Coreで使う。personModelCoverageが低くても、既知のaspectはotherPersonModelsとして渡す。

AttentionCandidateは次の順で強い方向を示す。

```text
基本情報が不足
  → name-gap / basic-gapが強い
  → person-depthとmemory-gapはbasicRampで弱い

基本情報がある程度ある
  → person-depthとmemory-gapが強くなる
  → 必要ならConcernやweb調査をDesireとして選べる

person_modelとMemoryが蓄積する
  → personScoreが下がる
  → 既知の人物像とMemoryを使い、Concernやweb調査を選びやすくなる
```

### 注意点

- `AttentionCandidate`はDesireを決定しない。Desire SelectorがEventと照らして候補を選ぶ。
- Desire SelectorとContextLoaderは、activeなConcernだけを`currentConcern`とconcern候補へ渡す。active Concernは1つだけである。
- `Agent Core`はprofile、coverage、askPolicyをpromptで受け取らない。`personBasicValues`、currentSelf、Desireなどを使う。
- `PersonKnowingProfile`の利用は、active Concernの強制終了やfocusの書き換えを行わない。`ConcernLifecycle`は自身の判断でfocusを更新し、Concernを終了する。
- `PersonKnowingProfile`は保存しない。対象subjectがあるContextで毎回計算する。
- Memoryのcluster assignmentとReflectionは、Agent Coreの応答と同じtransactionでは終わらない。情報がprofileへ反映されるまで遅延する。
- `memory-gap`はMemoryを増やす方向を示すだけで、Memoryの保存を直接実行しない。Memoryは応答後のReflectionまたはExperience Integrationが作る。
- `person-depth`の候補は未充足aspectから作る。未充足aspectが4件以上ある場合、上位3件に入らないaspectはDesire Selectorへ渡らない。
- 評価シナリオ6〜8は保留である。Continuous DriveとAttention layerの評価は、既存のprofile評価runnerで確認する。

### 実装の入口

| 内容 | ファイル |
|---|---|
| ContextLoader | `src/infrastructure/persistence/postgres-agent-context-loader.ts` |
| profile計算 | `src/application/person-knowing-profile.ts` |
| profile service | `src/infrastructure/persistence/postgres-person-knowing-profile.ts` |
| Continuous Drive | `src/application/continuous-drive.ts` |
| AttentionCandidate | `src/application/continuous-drive-attention.ts` |
| Desire Selector | `src/infrastructure/agent/desire-selector-model.ts` |
| Agent Coreのprompt view | `src/infrastructure/agent/deep-agent-harness.ts` |
| Memory保存 | `src/infrastructure/persistence/memory-write-repository.ts` |
| topic assignment | `src/infrastructure/persistence/postgres-memory-topic-assignment.ts` |
| Reflection | `src/infrastructure/persistence/postgres-reflection.ts` |
| Concern focus | `src/application/concern-create.ts` |
| Debug UI | `src/debug-ui/repository.ts` / `src/debug-ui/page.ts` |
| profile評価 | `src/evaluation/profile-scenarios.ts` / `tests/evaluation/person-knowing-profile-evaluation.test.ts` |

### 関連Issueとの対応

| Issue | この仕組みでの役割 |
|---|---|
| 324 | currentSelfをself aspectの契約へ変更する |
| 325 | Self reflectionをaspect更新へ移行する |
| 326 | selfのconfig v2と旧field削除を完了する |
| 327 | other person_modelの初期化とRelationship Reflection更新を実装する |
| 329 | Memoryのembedding同期化と更新時cluster再assignを実装する |
| 330 | topic clusterのmergeを実装する |
| 331 | Concern focus選択へPersonKnowingProfileを反映する |
| 332 | Debug UIのprofile指標とself / relationship表示を完成させる |
| 333 | PersonKnowingProfileとContinuous Driveの評価scenarioを追加する |
| 334 | other person_modelをAgentCoreInputと各層へ接続する |
| 335 | relationshipsをstate / config / Reflection / Debug UIから削除する |
| 336 | PersonKnowingProfileのConcern focus要件とsubject選択を文書化する |
| 337 | Debug UIのprofile表示とbasicRamp方針を要件・設計へ反映する |
| 338 | PersonKnowingProfileの評価シナリオとrubricを上流文書へ反映する |

328は334と335へ分割された。

現在の実装には、上記に加えて次の変更が反映されている。

- 340: age / livingSituationをbasicCoverageへ含める
- 341: person-depthを未充足aspectから作り、memory-gap候補を追加する
- 342: 初期のother person_modelを「まだ知らない」にする

### 会話の区切りでのperson-review

日次のReflectionとは別に、会話が落ち着いたときに`person-basic`と`relationship`だけを実行する。Memory、Concern、SelfChangeはこの実行で更新しない。

```text
最後のEventから一定時間、新しいEventがない
かつ
前回のReflection完了後に未処理のEventまたはMemoryが一定数ある
かつ
未処理のMemoryが1件以上ある
```

この条件を満たすと、person-reviewのReflectionが作られる。Eventだけが新しく、Memoryが新しい場合は実行しない。待ち時間と必要件数は環境変数で設定する。

```text
PERSON_REVIEW_QUIET_MS=600000
PERSON_REVIEW_MIN_PENDING=3
```

person-reviewは`person-review:`で始まるreflection IDで実行する。日次のReflectionは、この実行を前回のEvent windowとして使わない。person-reviewはEvent windowを進めず、次の日次Reflectionが作成するMemory、Concern、Selfの入力へ影響させない。
