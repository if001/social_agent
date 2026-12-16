# 相手の情報を集める仕組みの処理フロー

日付: 2026-12-16  
状態: 実装の整理  
関連Issue: 324〜338、340〜342

## この文書の目的

Issue 324〜338で追加した、相手の情報を集める仕組みを、実行時の処理単位とデータの流れで整理する。特に、次の点を確認できるようにする。

- どのデータを、どのモジュールが読み書きするか
- 情報の不足が、どのようにAttentionCandidateとDesireになるか
- Desireに基づく行動の結果が、どのように次の情報収集へつながるか

ここでは実行時の流れを扱う。Debug UIと評価は、実行時の判断には参加しないため、最後に参照先として記載する。

## 用語と保存先

| 名前 | 保存先 | 内容 |
|---|---|---|
| PersonBasicKnowledge | `person_basic_knowledge` | 相手の基本情報。agentId × subjectId × fieldごとにstatusとvalueを持つ |
| person_model | `person_models` / `person_model_aspects` | observerがsubjectについて持つ人物像。selfとotherを同じ構造で保存する |
| Memory | `memories` / `memory_subjects` | Eventから作られた経験・知識。subjectとembeddingを持つ |
| topic cluster | `person_topic_clusters` / `person_topic_assignments` | MemoryのembeddingをobserverAgentId × subjectIdごとにまとめたクラスタ |
| PersonKnowingProfile | tableなし | 対象subjectがある場合、上記の保存データからContextLoaderが計算する |
| AttentionCandidate | tableなし | Continuous Driveが作る、Desire Selector向けの注意候補 |

`Relationship`は`person_models`へ移した。`AgentState`にはRelationshipを保存しない。`user-main`は`agents`にrowを持たず、person_modelのsubjectとして扱う。

## 全体の処理フロー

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

## 情報の不足から行動、収集までの循環

```mermaid
flowchart LR
  subgraph Gaps["不足している情報"]
    G1["basicCoverage / nameDeficit"]
    G2["personModelCoverage / 未充足aspect"]
    G3["topicBreadth / topicDepth"]
    G4["state.concerns[0]のfocus"]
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

## 不足の計算

### basicCoverage

`basicCoverage`は`PersonBasicKnowledge`の10 fieldを重み付きで計算する。呼び名の不足は`callName`の状態から`nameDeficit`として別に計算する。

- 10 fieldは`callName`、`pronouns`、`language`、`timezone`、`location`、`occupation`、`affiliation`、`workStudyStatus`、`livingSituation`、`age`
- fieldの重みは合計1.10で正規化する
- statusが`known`なら1、`stale`なら0.5、`unknown`なら0として重みを合計する
- 未充足fieldは`basicGaps`に含まれる
- `nameDeficit`は`callName`が`known`なら0、`stale`なら0.5、`unknown`なら1

`PersonBasicKnowledge`のfieldは、初期状態ではすべて`unknown`である。

### personModelCoverageと未充足aspect

`personModelCoverage`は`person_models`のaspectから計算する。

- aspectはcharacter、values、communicationStyle、boundaries、stance
- aspectの重みはstanceを0.8、その他を1.0とする
- confidenceはconfirmedを1、inferredを0.5、uncertainを0とする
- self person_modelはprofileの対象から外す

未充足aspectは次のいずれかに当てはまるaspectである。

- aspect rowがない
- summaryが空
- confidenceが`confirmed`ではない

未充足aspectは`person-depth`候補のsourceになる。現在の実装では、1 aspectにつき1候補を作り、全体の上位3件に入る候補だけをDesire Selectorへ渡す。

### topicBreadthとtopicDepth

`topicBreadth`と`topicDepth`はMemoryのtopic clusterから計算する。

- `topicCount`はクラスタサイズが2以上のものを数える
- `topicDepth`はtopicサイズの中央値から計算する
- `topicBalance`はサイズ1を含む全クラスタのサイズ分布からエントロピーを計算する
- `topicBreadth`はtopicCountとtopicBalanceから計算する
- Memoryの保存後に、別のtransactionでcluster assignmentとmergeを行う

`topicBreadth`と`topicDepth`の不足は`memory-gap`候補のsourceになる。Memoryの内容は、会話や出来事から作られる。

## Continuous DriveとAttentionCandidate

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

## モジュールの入力と出力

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

## 各データが更新される経路

### PersonBasicKnowledge

1. Reflectionは、fieldが`unknown`の場合、または`known`でlastConfirmedAtがfieldごとの期限より古い場合に、検索対象のfieldを選ぶ。
2. PersonBasic Reflectorが対象fieldについてMemoryから1件のclaimを返す。
3. `#commitPersonBasicTarget`が`person_basic_knowledge`へ保存する。
4. 次のContextLoaderが`basicCoverage`と`basicGaps`を計算する。

Agent Coreは既知の`personBasicValues`だけを使う。coverageとaskPolicyはDesire Selectorで使い、Agent Coreのprompt viewには渡さない。

### person_model

- self person_modelはinitial-selfとself-mood Reflectionで更新する。
- other person_modelはinitial-selfとRelationship Reflectorで更新する。
- Relationship Reflectorは対象subjectの他のperson_model aspectを部分更新し、versionを増やす。
- Desire Selector、Observation Gate、Concern作成はotherPersonModelsを読む。
- `person_models`のsubjectが`agent:`形式や不正なIDの場合は保存時に拒否する。
- `user-main`はagentsのrowを持たないが、person_modelのsubjectとして扱う。

### Memoryとtopic cluster

1. EventからMemoryの作成または更新が行われる。
2. Memoryのembeddingを保存時に準備し、Memoryの列へ保存する。Embedding providerが設定されていない場合は空になる。
3. 保存後に、Memoryをsubjectのtopic clusterへ割り当てる。
4. 割り当て時にclusterの作成、既存clusterへの追加、merge、空clusterの削除を行う。
5. 割り当てに失敗したMemoryは未割り当てのまま残る。後続の未割り当てMemory処理で再試行できる。

現在の実装では、`assignPending`はReflectionのreconciliation処理と`memory:backfill` CLIから呼ばれる。ContextLoaderはtopic clusterを読むだけで、cluster assignmentは行わない。

## 情報収集が進む条件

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

## 注意点

- `AttentionCandidate`はDesireを決定しない。Desire SelectorがEventと照らして候補を選ぶ。
- ContextLoaderは`state.concerns[0].focus`をconcern候補に渡す。`state.concerns`はactiveとinactiveの両方を含むため、現在の実装ではconcern候補がactive Concern由来とは限らない。
- `Agent Core`はprofile、coverage、askPolicyをpromptで受け取らない。`personBasicValues`、currentSelf、Desireなどを使う。
- `PersonKnowingProfile`の利用は、active Concernの強制終了やfocusの書き換えを行わない。`ConcernLifecycle`は自身の判断でfocusを更新し、Concernを終了する。
- `PersonKnowingProfile`は保存しない。対象subjectがあるContextで毎回計算する。
- Memoryのcluster assignmentとReflectionは、Agent Coreの応答と同じtransactionでは終わらない。情報がprofileへ反映されるまで遅延する。
- `memory-gap`はMemoryを増やす方向を示すだけで、Memoryの保存を直接実行しない。Memoryは応答後のReflectionまたはExperience Integrationが作る。
- `person-depth`の候補は未充足aspectから作る。未充足aspectが4件以上ある場合、上位3件に入らないaspectはDesire Selectorへ渡らない。
- 評価シナリオ6〜8は保留である。Continuous DriveとAttention layerの評価は、既存のprofile評価runnerで確認する。

## 実装の入口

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

## 関連Issueとの対応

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

## 会話の区切りでのperson-review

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
