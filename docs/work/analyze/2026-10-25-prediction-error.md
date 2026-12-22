# 分析レポート：prediction-error-design 精査（2026-10-25）

## 対象

| 項目 | 内容 |
|---|---|
| 段階 | spec-review（`spec/prediction-error-design.md` の追加案） |
| 基準 | `spec/personal-agent-concept-design-restructured-v2.md`、`spec/personal-agent-implementation-design-v2.md`、`docs/D2/REQUIREMENTS.md`、`docs/D2/ARCHITECTURE.md`、`docs/D2/AGENT_MOTIVATION_MODEL.md`、`docs/work/notes/prediction_error.md` |
| 照合した成果物 | `spec/prediction-error-design.md`、既存spec、docs、実装（Memory検索・Context構築・永続化・Reflection・Scheduler・Tool）、関連テスト |
| 対象のコミット | 未コミット（`spec/prediction-error-design.md` は新規追加） |

## 要約

| 重大度 | 件数 |
|---|---|
| CRITICAL | 2 |
| HIGH | 6 |
| MEDIUM | 7 |
| LOW | 2 |

機械検査：ERROR 0 件 / WARN 25 件 / INFO 4 件。WARN 25件は、新規C-30〜C-54がまだ下流docsから参照されていないため。

## 結論

追加案は、予測・誤差・背景経験の関係を丁寧に定義している。一方で、現行システムが意図的に削除した「Interaction後の分割後処理」「Memory種別ごとの保存経路」「認知処理の分割」に近い構造を再導入している。また、既存のAgentCore評価、Memory更新、Reflection、Context Tool、RAG実装と重複する部分が多い。

実装前に、次の3点を決める必要がある。

1. 背景経験を既存Memoryと分けるのか、同じStoreで `origin` によって分けるのか。
2. G1/G2の追加LLM callを、既存の「LLM call数を増やさない」要件の例外として認めるのか、AgentCoreの同一callへ統合するのか。
3. 予測誤差を既存のMeaning / Feeling / Mood / Desire / Concernへどう接続するのか。接続しないなら、予測は認知機能ではなく分析用のsidecarになる。

## 指摘

| # | 重大度 | 観点 | 内容 | 根拠 | 直す側の候補 |
|---|---|---|---|---|---|
| 1 | CRITICAL | A 一次ドキュメントとの矛盾 | 背景経験を既存Memoryと別Storeにし、初期化のたびに上書きする案は、Memoryを経験・知識・自己関連経験の検索可能な単一StoreとするC-10と、初期記憶も通常の記憶として検索・更新するnoteの記述に反する。 | C-10（`spec/personal-agent-concept-design-restructured-v2.md:332`）、note 46・50行、新C-43/C-45、`docs/D2/ARCHITECTURE.md:208`「Memory種別ごとの保存経路」削除済み | 上流（C-10の変更承認）／実装（既存Memoryに`origin=background`を持たせ、背景行だけ上書き） |
| 2 | CRITICAL | A / E | G1/G2を毎ターン追加のLLM callにする案は、「通常Interactionに必要なLLM call数と失敗点が現行より増えない」要件と、最小限の状態・処理を追加するC-18/C-19に反する。 | `docs/D2/REQUIREMENTS.md:75`、C-18（`spec/personal-agent-concept-design-restructured-v2.md:639`）、C-19（`:717`）、新C-34 | 上流（NFRの例外化、要承認）／実装（AgentCoreの同一callに予測・誤差評価を含める） |
| 3 | HIGH | A / D | G1/G2の`memoryCandidates`自動保存は、AgentCoreの`remember`とReflectionによるMemory生成に続く第三の書込み経路になる。FR-23のPatch対象限定と、Agent Coreが即時Memory候補を提案する変更境界に反する。 | `docs/D2/REQUIREMENTS.md:127` FR-23、`docs/D2/AGENT_MOTIVATION_MODEL.md:101-103`、新C-37、`src/infrastructure/persistence/postgres-runtime-persistence.ts:36` | 下流（FR-23の更新）／実装（単一のMemoryWriteServiceへ統合し、G1/G2は提案だけにする） |
| 4 | HIGH | A / D | G3の`updateCandidates`は、State Patch、Concern Proposal、Reflectionの更新経路と重複する。Self変更をReflectionだけに許すNFR-2と、Patch対象を限定するFR-23に反するおそれがある。 | NFR-2（`docs/D2/REQUIREMENTS.md:108`）、FR-23（`:127`）、FR-41（`:158`）、`docs/D2/AGENT_MOTIVATION_MODEL.md:101-103`、新C-40 | 下流（G3出力から更新候補を外す）／実装（G3は仮説評価だけを返し、MainAgentが既存Patch/Toolを使う） |
| 5 | HIGH | A / D | G3を別DeepAgent・遅延Event・MainAgent再判断で動かす具体的なEvent/Run連鎖が未定義。現行`AgentRuntime`は1 Eventにつき1 harnessを実行し、Agent単位で直列化するため、G3が次ターンのユーザー入力を待たせる可能性がある。 | `src/application/agent-runtime.ts`の`#serialize`、`src/application/scheduler.ts`、新C-39/C-41/C-42 | 実装（G3結果を別Eventとして保存し、次user-messageでMainAgentが読む）／下流（待ち時間と優先順位を要件化） |
| 6 | HIGH | A / F | 予測誤差が既存のMeaning / Feeling / Mood / Desire / Concernのどこへ入るかが定義されていない。C-48は記憶更新の入力とだけ書き、感情・動機への接続がないため、プロジェクト目的である一個体の認知から切り離される。 | `docs/D2/AGENT_MOTIVATION_MODEL.md:99-125`、`docs/D2/REQUIREMENTS.md:30-36`、新C-48 | 上流（予測誤差と感情・動機の関係をCとして追加、要承認）／下流（`Feeling`や`Concern`候補への変換規則） |
| 7 | HIGH | A / F | 評価が的中率と期待度校正に偏り、個体差、感情変化、非迎合、自己連続性への影響を評価していない。予測精度を上げるほどユーザーに合わせるAssistantへ近づく危険がある。 | 新C-53、`docs/D2/REQUIREMENTS.md:48-78`の評価方針、`docs/D2/TEST_STRATEGY.md:63-74` | 上流（評価方針に個体差・非迎合の指標を追加、要承認）／下流（paired evaluationへ予測誤差条件を追加） |
| 8 | HIGH | A / E | 新specが25個のC ID、8領域の永続化、9個のTool、G3用のDeepAgent追加、新しいScheduler種別、新しいMemory種別、背景経験生成pipelineを一度に追加しており、C-18/C-19の「最小限」と既存docsの非目標に反する規模になっている。 | 新spec全体、C-18/C-19、`docs/D2/ARCHITECTURE.md:199-210` | 上流（MVPへ縮小、要承認）／下流（表・Tool・SchemaはARCHITECTUREへ移す） |
| 9 | MEDIUM | D / 実装 | 背景経験の専用Storeは、既存の`memories`用の埋め込みLifecycle・検索・監査と別の経路になる。既存`PostgresMemoryRetriever`は本番compositionで使われておらず、`memory_search`はILIKE検索であるため、新specの「RAG」は既存実装の延長になっていない。 | `src/infrastructure/persistence/postgres-memory-embedding.ts`、`postgres-memory-retriever.ts`、`src/infrastructure/tools/agent-context-tools.ts:109`、`src/bootstrap/bot-composition.ts:60-70` | 実装（既存Memoryに`origin`を追加して同じ検索・埋め込みを再利用）／既存Retrieverを本番へ配線 |
| 10 | MEDIUM | D / 過剰 | G3の専用Toolは、既存の`memory_search`、`user_context_get`、`relationship_search`、`self_get`、`concern_list/get`と重複する。`get_related_episodes`、`get_shared_knowledge`、`get_beliefs`、`get_relationship_context`には既存の裏付けSchemaがない。 | `src/infrastructure/tools/agent-context-tools.ts:38-150`、新spec 7.2 | 下流（Toolを既存の検索Toolの拡張に統合）／実装（`source`や`kind`の引数追加） |
| 11 | MEDIUM | A / D | `common-ground`をMemory kindに追加しても、「Agentが知る」「ユーザーが知る」「両者が共有していると考える」を区別する構造がない。既存のsemantic + subject、Relationship、Memoryで表現できる可能性がある。 | 新C-49、`src/domain/contracts.ts:186`の既存kind、`docs/D2/REQUIREMENTS.md:103` FR-10 | 下流（Common Groundの構造を定義）／上流（C-10の拡張、要承認） |
| 12 | MEDIUM | D / 過剰 | `predictionContext`は`previousAssessment`、`previousDesire`、`recentExperiences`と重複し、予測・誤差の専用tableは`agent_runs.result`や`events`と監査情報が重複する。G1/G2は応答後の独立処理なのでEvent/Runを持たず、監査・transactionの境界が曖昧になる。 | `src/domain/contracts.ts:285-309`、新spec 11章、`src/infrastructure/persistence/event-transaction.ts` | 実装（予測をinternal Event/Runとして記録し、`result` JSONBへ保存）／下流（predictionContextの最小項目を定義） |
| 13 | MEDIUM | D / 過剰 | 背景プロフィールtableは、`initial-self`、`persona`、`Self`、`agents.config`と役割が重複する。どれが正本か決まらないと、生成後にpersonaを直したときの一貫性が崩れる。 | `config/initial-self/*.yaml`、`config/personas/*.yaml`、`src/operations/operations.ts`、`src/domain/contracts.ts:114-136`、新spec 8.2 | 下流（YAMLを正本にし、`agents.config`かSelfへ投入）／実装（profile tableを追加しない） |
| 14 | MEDIUM | F | `interpretation`、`surprise`、`attribution`は、既存のObservation（summary/facts）とAssessment（meaning/feeling）と概念が重なる。二重解釈になると、どの値がAgentの主観なのか分からなくなる。 | `src/domain/contracts.ts:70-78`、`docs/D2/AGENT_MOTIVATION_MODEL.md:125`、新C-36 | 上流（Observation / Interpretation / Meaningの関係を定義、要承認）／下流（最小項目へ縮小） |
| 15 | MEDIUM | E / 実装 | 新Tool、`AgentCoreInput`の新field、`common-ground` kind、背景経験tableは、既存の厳密なTool一覧test、`AgentCoreInputSchema`のstrict test、Context 4,500 token test、prompt長testに影響する。影響範囲が新specに書かれていない。 | `tests/integration/persistence.test.ts:290`、`tests/unit/agent-prompts.test.ts`、`tests/unit/memory-context.test.ts`、`tests/contract/agent-harness.contract.test.ts` | 実装（test fixtureと期待値の更新をIssueに含める）／下流（NFR-4の再評価） |
| 16 | LOW | F | G3が追加発話した場合、既存の次ターン予測`P_t`が古くなる。新specは未決としているが、誤差評価に古い予測を使うと誤った驚きが記録される。 | 新spec 5.2、7.5、15章 | 下流（予測をstaleにする条件と再予測の有無を決める） |
| 17 | LOW | D | Debug UIとCLIの表示範囲が未決のまま、C-54はDebug UIに限定した。実装Issueの受け入れ条件が曖昧になる。 | 新C-54、新spec 15章 | 下流（表示項目と受け入れ条件を決める） |

## 目的との整合性

現行プロジェクトの目的は、便利なAssistantではなく、経験で個体化する一個体を作ることである（`docs/D2/REQUIREMENTS.md:7-16`）。追加案の予測・誤差は、次のように使う場合だけ目的と噛み合う。

- 予測誤差が、そのAgentのMeaning、Feeling、Mood、Concern、Relationship、Actionのどれかを変える。
- 同じ観測でも、背景経験とSelfが違えば異なる予測・解釈・行動になる。
- 予測精度そのものを最適化しない。予測が外れること、誤解すること、信念を維持することが個体性として許容される。
- 背景経験が応答の装飾ではなく、解釈と行動の根拠として再利用される。

現状の新specは、このうち「記憶更新による予測性能の向上」に寄っており、一個体の感情・動機への接続が弱い。C-53の評価も、個体差や非迎合ではなく的中率を主指標にしている。

## 既存RAGの再利用案

現行のMemory取得は一つの経路ではない。

| 経路 | 実装 | 状態 |
|---|---|---|
| `memory_search` Tool | `src/infrastructure/tools/agent-context-tools.ts:109` | 本番で使用。`content` / `importance` のILIKE検索 |
| `user_context_get` Tool | `agent-context-tools.ts:72` | 本番で使用。subject付きMemory、Relationship、最近の質問 |
| `relationship_search` Tool | `agent-context-tools.ts:122` | 本番で使用。State.relationshipsから検索 |
| `PostgresMemoryRetriever` | `postgres-memory-retriever.ts` | vector + keyword + subject + recency。本番compositionでは未使用 |
| `PostgresMemoryEmbeddingLifecycle` | `postgres-memory-embedding.ts` | `memories` table専用。背景経験tableには未対応 |

推奨する再利用順序は次のとおり。

1. **背景経験を既存`memories`に置く**。`origin`（`conversation` / `background`）と `immutable` を追加し、背景行だけ初期化時に置換する。これにより、`PostgresMemoryRetriever`、`PostgresMemoryEmbeddingLifecycle`、`memory_subjects`、`evidence`、`ContextBuilder`の重複排除をそのまま使える。
2. **`PostgresMemoryRetriever`を本番へ配線する**。`RelevantMemoryQuery`に`origins`を追加し、G1/G2のRuntime pre-RAG、G3の検索、MainAgentの`background_experience_search`を同じServiceへ寄せる。
3. **新しいToolを増やさない**。`memory_search`に`source`（`conversation` / `background` / `all`）と`kind`を追加し、`user_context_get`と`relationship_search`をG3でも使う。専用Toolは、既存Toolで表現できない検索だけに限定する。
4. 背景経験を別tableにする場合でも、埋め込み・検索・監査の共通interfaceを先に抽出する。別tableのまま`PostgresMemoryEmbeddingLifecycle`をコピーしない。

## 推奨MVP

実装前に、次の範囲へ縮小することを提案する。

- 予測はG1/G2の1回の構造化出力に限定し、G3は後続Issueへ分離する。
- 背景経験は既存Memoryの`origin=background`で表現し、専用table・専用embedding・専用retrieverを追加しない。
- 予測・誤差の永続化は1つの`prediction_records`（JSONB）にまとめ、`agent_runs.result`と監査情報を重複させない。
- Memory更新はAgentCoreの`remember`/PatchとReflectionに集約し、G1/G2は提案だけにする。
- G3を実装する場合も、既存の`memory_search`、`user_context_get`、`relationship_search`、`self_get`、`concern_*`を再利用する。
- 評価は、予測的中率に加えて「同じ観測で背景経験・Selfが違うと解釈・行動が変わる」「予測誤差がFeeling/Mood/Concern/Actionへ影響する」「共有経験を捏造しない」を確認する。
- 背景経験はまず1体20〜30件で試し、行動差と検索品質を確認してから100件へ増やす。

## Issue化を推奨する指摘

- #1：背景経験の保存先とC-10の関係を決める。一次ドキュメントの修正を含むため、ユーザーの承認が必要。
- #2：G1/G2の追加LLM callを要件の例外にするか、AgentCoreの同一callへ統合するか決める。一次ドキュメントの修正を含むため、承認が必要。
- #3：Memoryの書込み経路を一つに統合する。FR-23とAGENT_MOTIVATION_MODELの更新境界に合わせる。
- #4：G3の`updateCandidates`を廃止し、既存Patch/Concern/Reflectionへ寄せる。
- #5：G3のEvent/Run連鎖と、次user-messageを待たせない実行方式を決める。
- #6：予測誤差とMeaning/Feeling/Mood/Concernの接続を定義する。一次ドキュメントの修正を含むため、承認が必要。
- #7：評価に個体差・非迎合・感情変化の指標を追加する。
- #8：新specをMVPへ縮小し、table/Tool/Schemaの詳細をARCHITECTUREへ移す。
- #9：背景経験のRAGを既存Memory/RAGへ統合する。
- #10：G3の専用Toolを既存Toolの拡張へ統合する。

## 改訂後の状態（2026-10-25）

上の指摘は初版 `spec/prediction-error-design.md` に対するものである。ユーザーの方針を受けて、次のように改訂した。

| 指摘 | 改訂後の扱い |
|---|---|
| #1 背景経験の別Store | 別tableを維持する方針を確定。C-10のMemoryを会話由来Memoryとし、背景経験を別Storeとする読み替えを明記。C-10の更新承認は残る |
| #2 G1/G2の追加LLM call | 追加callを採用。既存NFRの例外とし、`docs/D2/REQUIREMENTS.md` の更新を明記 |
| #3 Memory書込み経路 | `MemoryWriteService` を単一の書込み経路として追加。観測候補は提案とし、明示事実だけ自動受理 |
| #4 G3の更新候補 | `updateCandidates` を削除。G3は仮説評価・調査結果だけを返し、MainAgentが既存Patch/Toolを使う |
| #5 G3のRuntime連鎖 | `prediction-g3-result` Event、低優先度実行、次user-message優先を追加 |
| #6 感情・動機への接続 | 第6章「予測誤差と感情・動機の循環」を追加。誤差→Meaning/Feeling→誤差低減Desire→Action→Memory更新→次予測を定義 |
| #7 評価の偏り | 循環、個体差、非迎合、記憶更新後の誤差変化を主指標に追加。的中率は診断指標へ変更 |
| #8 過剰・縮小 | MVP縮小は行わない方針。重複する専用Tool、profile table、候補table、更新候補を削除 |
| #9 RAGの重複 | 共通RetrievalService（vector + keyword + subject + recency）を追加。既存Retrieverの本番配線とEmbeddingLifecycleの共通化を明記 |
| #10 G3専用Tool | 専用Toolを削除。`retrieval_search` と既存Toolのadapterへ統合 |
| #11 Common Ground | kindと構造（content、subject、evidence、importance）を定義 |
| #12 予測永続化の重複 | `prediction_records`、`prediction_evaluations`、`g3_tasks` に整理。候補tableはJSONBへ統合 |
| #13 プロフィール重複 | profile tableを削除。YAMLを正とし、`agents.config` またはSelfへ投入 |
| #14 解釈項目の重複 | `interpretation` はObservationとMeaningの中間として残し、`difference`/`uncertainty`と分離 |
| #15 テスト影響 | 未解決。Tool adapter、AgentCoreInput、Context budget、prompt長の更新をIssueに含める |
| #16 G3追加発話後の予測 | 未決として維持 |
| #17 CLI表示 | 未決として維持 |
| 追加：予測対象と記憶更新の対応 | 意味タグや予測記録IDは使わず、予測誤差・観測・contextSummaryをqueryにしたRAGでmemoryUpdateCandidatesを取得し、update・create・no-opを選ぶ。更新対象はcandidateIndexからMemory IDへ解決する |
| 追加：Memory更新の欠落 | 既存実装はMemoryの新規作成のみで、既存Memoryの更新経路がない。MemoryWriteServiceにupdateとno-opを追加する |
| 追加：Event分離 | user-message、memory-update、reflectionに分ける。memory-updateは決定済みの更新計画を適用するEventで、MemoryWriteServiceとRAG更新対象取得をReflectionと共通化する |

残る主な承認・決定事項は、C-10の更新、memory-update Eventの実行主体と優先制御、予測のTTL、CLI表示、同じ状況かどうかを判定する類似度の方法である。NFRの例外化は承認済み。

## 機械検査の結果

```text
# ID トレース検査結果

| 接頭辞 | 定義数 |
|---|---|
| C | 54 |
| OV | 0 |
| FR | 47 |
| NFR | 13 |
| AC | 10 |
| UI | 0 |
| ADR | 11 |
| W | 0 |

ERROR 0 件 / WARN 25 件 / INFO 4 件
```

WARN 25件は、新しいC-30〜C-54がまだ`docs/D2/REQUIREMENTS.md`などから参照されていないため。docs更新後に解消する想定。textlintはこのプロジェクトに導入されていないため、textlintとtable-length検査は対象外。
