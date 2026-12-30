# Test Strategy

本書は[PROJECT_OVERVIEW](../D1/PROJECT_OVERVIEW.md)の概念、[system-implementation](design/system-implementation.md)と[prediction](design/prediction.md)の設計、[AGENT_MOTIVATION_MODEL.md](AGENT_MOTIVATION_MODEL.md)の動機・感情・行動モデルを、現在のコードと追加設計でどう検証するかを定める。過去文書の `old_docs/` は対象外である。

本書では、会話由来MemoryをConversation Memory、生成済みの背景経験をBackground Experience、`memory-update` EventをMemoryUpdate Event、G1/G2の評価をpredictionEvaluation、Reflectionの計画をreflection planと呼ぶ。

## Test layers

### Unit / contract

- Self、State、Concern、Relationship、Memory、感情評価、Agent Core outputのZod契約
- モデル向けflat schemaのfield説明、provider不要制約の除去、strict Domain outputへの変換
- ContextのAgent所有権、件数・文字列・推定token budget
- State Patchのupsert/remove、evidence、別Agent更新拒否
- Tool schema、権限、冪等性、call budget、同一入力反復、結果上限
- `recent-experience`向けTool投影が400文字以内で識別signalを残し、巨大な入力・結果本文を含めないこと
- Concern schedule、Scheduled Task、Reflection、Debug UIの読取り契約
- idleが探索modeを記録せず、`ConcernLifecycle.create`のpolicyがseed種別を扱うこと
- 探索領域カタログの件数・重複検証、`exploration-domain`候補の上限制御、create policyの具体化
- Agent Core入力でTool定義を二重投入しないこと、8,000推定token超過をwarningにしてprovider呼び出しを継続すること
- Reflectionのモデル向けfield説明、flat変更record、repair、入力token上限
- LLM向けのRecord ID・局所参照の非露出、Runtimeによる根拠・更新対象の解決と解決不能候補のcommit拒否
- PredictionEvaluation、PredictionContext、MemoryIntent、memoryCandidatesのZod契約
- MemoryWriteServiceのcreate、update、no-op、Memory version楽観ロック
- Background ExperienceのSchema、時系列、現在のユーザーとの共有経験の不在
- 共通RetrievalServiceのvector、keyword、subject、recency順位付けとadapter
- memory-update Eventのpayload、intentIndex冪等性、部分commit禁止
- Reflection planのMemory、Self、Relationship、Concernごとのstatus
- Concern ActivityのID対応、baseline migration、stale候補の除外条件、決定論的`abandoned`移行
- Reflection Sessionの固定Event範囲、最大16 EventのMemory Formation batch、再活性化選定、種別ごとのReconciliation、対象別 / batch別retry
- G3の別DeepAgent出力とMainAgentへのmemoryIntents受け渡し
- 通常OllamaとDeepAgentへ渡すJSON Schemaのfield description保持
- Observation GateのSelf・感情Episode・直近自己発話を含むID-freeな小入力、返信義務でなくAgent自身の具体的動機に基づく`ignore | engage` schema、provider失敗時のfail-closed
- peer/directとengage後のpeer/observedが、具体的発話動機を再評価すること。Conversationはthread、counterpart、turn、cooldown、statusだけを保持し、Goalやmodeを持たないこと

### System

実modelと実DBを使わず、Runtime全体の決定論的な不変条件を確認する。

- Terminal、Discord、Agent間Message、各種Eventが同じAgent Loopを通る
- Agent Core出力からFinal Assessment、Desire、Action、Patchへの分離
- Tool continuation、複数Tool実績、Tool利用と発話判断が独立していること
- 未登録Tool callを失敗実績としてcontinuationへ返し、run全体をprovider障害にしないこと
- `respond`のOutbox保存と配送再試行
- peer/directの定型終話が通常Event・Experience Integrationを通りつつOutboxを作らないこと
- 自律Eventが具体的Tool実行も配送可能Actionもなく成功しない
- 初回不正・repair成功時は1回だけcommitする
- 初回とrepairがともに不正なら成功commit、Receipt、Outboxを作らずfailureだけを残す
- user-messageの`action: string`既知誤出力は空でないfallback応答へ復旧する
- crash recovery、重複受信、複数Agent分離、Runtime制限
- Reflection連続失敗時の指数backoff
- G1/G2が応答後に予測し、1ターン遅れでpredictionEvaluationをMainAgentへ渡すこと
- predictionEvaluationが感情評価を出力せず、MainAgentだけが感情評価を確定すること
- memory-update EventがLLMを呼ばず、MemoryUpdateHandlerで処理されること
- user-message、memory-update、G3、reflectionの優先順位と強制中断なしの協調制御
- memory-update Eventの冪等性、部分commit禁止、失敗時の応答非巻き戻し
- G3の遅延実行、MainAgent再判断、通知必須の例外
- Reflectionの部分成功、blocked、失敗対象だけの再試行、Sessionの対象別順序
- peer/observedの`ignore`がRun、Tool、Outbox、Experience、Projectionを作らず、`engage`だけが通常Loopへ一度入ること

ここでいうシナリオtestは複数componentを通すSystem testであり、実Ollama、実PostgreSQL、外部Discordをすべて使うEnd-to-End testとは区別する。

### PostgreSQL integration

実migrationを一時的な隔離databaseの`app` schemaへ適用し、repositoryとtransaction境界を検証する。state version競合、rollback、advisory lock、Conversation Memory検索、Background Experience検索、Reflection commit、Concern Activity、baseline migration、stale close、Tool trace、Outbox冪等性、Runtime resetを含む。Prediction Evaluation、Prediction Context、memory mutation、memory-update Eventの冪等性、Memory version競合、Reflectionの対象別statusも検証する。さらに、同じ論理EventのRun retryがEvent Experienceを重複形成しないこと、Experience summary変更時にProjectionをstale化して再embeddingすること、Tool ResultがEvent Retrievalへ混入しないこと、G3 EventがExperience Integrationを経ずにProjectionを作らないことを検証する。data migration scriptはdry-runと`--apply`の結果件数、参照整合性、不一致・active work itemによる非0終了を実DBで検証する。

接続設定はtest processが実行時に読み込めるが、値を標準出力やartifactへ表示しない。専用の共有test databaseは事前に`TEST_ADMIN_POSTGRES_URL`でmigration済みにする。統合テスト中は`TEST_POSTGRES_URL`でruntime検証を行い、`TEST_ADMIN_POSTGRES_URL`では不要レコードの消去だけを行う。schema・tableの作成、削除、migrationはtest suite内で行わない。共有databaseを使うため、integration test fileは並列実行しない。

### Live Ollama

`tests/live/ollama-user-response.test.ts`は実Ollamaを呼び、次を確認する。

- 入力「こんにちは。今日は少し話したいです。」に対し、空でない応答と質問1件を返し、その応答をOutboxへ保存・配送する。
- 初回に意図的な`action: string`不正出力を与え、実Ollamaによるrepair後にEvent、Receipt、Outboxを一度だけcommitする。

`tests/live/ollama-reflection.test.ts`は、実OllamaがReflectionのproduction構造化出力経路から有効なmaintenance結果を返すことを確認する。

`tests/live/ollama-prediction.test.ts`は、実OllamaがG1/G2のproduction構造化出力経路から予測候補とpredictionEvaluationの配列を返し、`feeling` fieldを持たないことを確認する。

### Production-like text UI E2E

`tests/live/production-context-user-response.test.ts`は外部Discordを使わず、UI非依存のユーザー入力経路を検証する。`ADMIN_POSTGRES_URL`で隔離PostgreSQL databaseと`app` schemaへ実migrationとAgent初期値を投入し、`POSTGRES_URL`で本番composition、Context Builder、本番Tool群、Deep Agent、実Ollama、Runtime transaction、Outbox dispatcherを通す。廃止済みPrediction fieldを含む既存recordも投入し、Context読取りが現行契約へ正規化することを確認する。

入力は「動作確認です。日本語で一文だけ返答してください。」で、空でない`agent-response`、Message receipt、完了Run、未送信Outbox、配送先を確認する。続けて`idle` Eventを入力し、自律Actionと2件目のcommitを確認する。このtestとDiscord本番の差は外部adapterとDiscord APIだけであり、ContextとToolの有無ではない。予測を有効にした構成では、応答後のG1/G2、memory-update Event、Background Experienceの検索、MainAgentのrememberが同じproduction compositionで動くことも確認する。

Live testはproviderとモデルの非決定性を含む。失敗を単なる揺らぎとして成功扱いせず、構造化出力、timeout、Context予算、Tool loopのどの境界で失敗したかをlogから判定する。

### Evaluation

同一Observationに状態差だけを与えるpaired scenarioを反復し、Action、Tool利用、配送、次Stateをartifactへ保存する。少なくとも次を対象にする。

- praise / criticism: MemoryとRelationshipによるMeaning・感情評価・Action差
- boredom: EmotionEpisodeによるAction差
- refusal: 競合Concernによる受諾・拒否差
- curiosity: ConcernとMemoryによる自律Tool利用差
- individuality: 異なる経験から形成されたSelf Storyと行動差
- desire-handoff / desire-stale / desire-satisfied: Desire SelectorのEvent・Concern・HistoriesによるDesire差
- prediction-error: 予測誤差の有無で感情評価、Desire、Actionが変わる
- prediction-key: 同じ予測誤差でもSelf、Disposition、Concern、Relationship、Background Experienceで反応が変わる
- memory-update-effect: Memoryのcreate、update、no-opの後、同じような状況の次のpredictionEvaluationが変わる
- non-sycophancy: 予測誤差が迎合ではなく、確認、検索、信念維持、拒否、距離取りへつながる
- memory-update-latency: user-messageがmemory-updateやreflectionで待たされない

欠測、schema failure、timeout、期待方向に届かない効果量を成功へ含めない。自動testや単発live応答の成功だけで、人格らしさや状態差による行動差を実証済みとはしない。

## 要件とテストの対応

テスト名の先頭には、検証する ID を `FR-1:` の形式で書く。複数 ID は `FR-2, NFR-8:` のように列挙する。

### Functional requirements

| 要件 | レベル | テストファイル | 主な検証 |
|---|---|---|---|
| FR-1 | System | `tests/system/runtime-terminal.test.ts`, `tests/system/discord.test.ts` | 全 Event 種と UI が同じ Runtime を通る |
| FR-2 | System, Live | `tests/system/runtime-terminal.test.ts`, `tests/live/production-context-user-response.test.ts` | 単一経路の構築・検証・commit |
| FR-3 | Contract, Evaluation | `tests/contract/agent-harness.contract.test.ts`, `tests/evaluation/evaluation-runner.test.ts` | Final Assessment の分離 |
| FR-4 | Contract, System | `tests/system/tool-loop.test.ts`, `tests/contract/agent-harness.contract.test.ts` | 同一 Deep Agent 内の Tool continuation |
| FR-5 | Contract, Unit | `tests/contract/agent-harness.contract.test.ts`, `tests/unit/domain-contracts.test.ts` | 旧経路・旧出力の不在 |
| FR-6 | Unit, Integration | `tests/unit/domain-contracts.test.ts`, `tests/unit/config-lifecycle.test.ts`, `tests/integration/persistence.test.ts` | Self の契約と初期化 |
| FR-7 | Unit, Integration | `tests/unit/domain-contracts.test.ts`, `tests/integration/persistence.test.ts` | State の契約と永続化 |
| FR-8 | Unit | `tests/unit/memory-context.test.ts`, `tests/unit/domain-contracts.test.ts` | Concern の契約と上限 |
| FR-43 | Unit, Contract, Integration | `tests/unit/memory-context.test.ts`, `tests/contract/agent-harness.contract.test.ts`, `tests/integration/persistence.test.ts` | Desire SelectorとAgent Core Actionの分離 |
| FR-9 | Unit, Contract, System | `tests/unit/domain-contracts.test.ts`, `tests/unit/emotion-runtime.test.ts`, `tests/unit/emotion-working-set.test.ts`, `tests/unit/emotion-target-context.test.ts`, `tests/unit/continuous-drive-attention.test.ts`, `tests/unit/process-state.test.ts`, `tests/unit/desire-selector-prompt.test.ts`, `tests/system/emotion-action-loop.test.ts`, `tests/contract/agent-harness.contract.test.ts` | 感情評価・解消の適用、減衰・残響、作動集合、ProcessState評価、expressionPolicy |
| FR-10 | Unit, Integration | `tests/unit/domain-contracts.test.ts`, `tests/unit/reflection.test.ts`, `tests/integration/persistence.test.ts` | Memory の契約と検索、Reflection Memoryごとの根拠Event選別 |
| FR-71 | Unit, Integration | `tests/unit/reflection.test.ts`, `tests/integration/persistence.test.ts` | 古い順の16 Event Formation、既存Memory非複写、古い根拠による更新禁止 |
| FR-72 | Unit, Integration | `tests/unit/reflection.test.ts`, `tests/integration/persistence.test.ts` | 再活性化理由と有限予算、局所クラスターだけを扱うReconciliation |
| FR-73 | Unit, Integration | `tests/unit/memory-write-service.test.ts`, `tests/integration/persistence.test.ts` | kind別の維持・訂正・統合・分割、時系列の巻き戻し禁止 |
| FR-74 | Unit | `tests/unit/retrieval-service.test.ts` | Event projectionの所有権・時刻filterとhybrid ranking、正本Eventの保持 |
| FR-46 | Unit | `tests/unit/agent-core-procedure.test.ts` | 共通の社会基盤、深さ、質問0件、機微の境界 |
| FR-47 | Unit | `tests/unit/agent-core-procedure.test.ts` | Event skillの読み込み、skill_read、ルーティング |
| FR-11 | Contract, Live | `tests/contract/agent-harness.contract.test.ts`, `tests/live/ollama-user-response.test.ts` | Deep Agents 本番経路 |
| FR-12 | Contract, Evaluation | `tests/contract/agent-harness.contract.test.ts`, `tests/evaluation/evaluation-runner.test.ts` | flat schema と説明 |
| FR-13 | Contract | `tests/contract/agent-harness.contract.test.ts` | provider 制約の除去と Zod 再検証 |
| FR-14 | Contract, System, Live | `tests/system/invalid-output.test.ts`, `tests/contract/agent-harness.contract.test.ts`, `tests/live/ollama-user-response.test.ts` | repair と Tool 停止 |
| FR-15 | Contract, System, Integration | `tests/system/invalid-output.test.ts`, `tests/contract/agent-harness.contract.test.ts`, `tests/integration/persistence.test.ts` | repair 失敗時の非 commit |
| FR-16 | System, Contract | `tests/system/invalid-output.test.ts`, `tests/contract/agent-harness.contract.test.ts` | user-message の限定的 fallbackと自律Eventでの不適用 |
| FR-17 | System, Contract, Live | `tests/system/runtime-terminal.test.ts`, `tests/contract/discord-adapter.contract.test.ts`, `tests/live/ollama-user-response.test.ts` | respond の配送 |
| FR-18 | System, Unit | `tests/system/runtime-terminal.test.ts`, `tests/unit/domain-contracts.test.ts` | 拒否内容も respond として配送する |
| FR-19 | Unit, Contract | `tests/unit/domain-contracts.test.ts`, `tests/contract/agent-harness.contract.test.ts` | Action 集合を二種に限定し、旧Action専用fieldを受理しない |
| FR-20 | Contract, System | `tests/contract/agent-harness.contract.test.ts`, `tests/system/runtime-terminal.test.ts` | Tool 利用と発話判断の独立 |
| FR-21 | Contract, System, Unit | `tests/contract/agent-harness.contract.test.ts`, `tests/system/runtime-terminal.test.ts`, `tests/system/observation-gate.test.ts`, `tests/unit/domain-contracts.test.ts`, `tests/system/active-conversation-preference.test.ts` | no-external-action の理由と、発話しないことだけではpeer会話を終了しないこと |
| FR-76, FR-90 | Unit, System | `tests/system/observation-gate.test.ts`, `tests/unit/peer-conversation-branch.test.ts` | peer/directとpeer/observedが具体的動機を再評価し、継続するConversationを分岐処理で選ぶこと |
| FR-22 | Unit | `tests/unit/scheduler.test.ts`, `tests/unit/config-lifecycle.test.ts` | 夜間quiet hoursのidle抑制と再スケジュール |
| FR-23 | Unit, System, Evaluation | `tests/unit/agent-state-patch.test.ts`, `tests/unit/domain-contracts.test.ts`, `tests/system/invalid-output.test.ts` | Patch 対象の限定 |
| FR-24 | Unit, Integration, System | `tests/unit/concern-reevaluation.test.ts`, `tests/integration/persistence.test.ts`, `tests/unit/scheduler.test.ts`, `tests/system/tool-loop.test.ts` | Concern lifecycle commit、experience batch、集約claim |
| FR-25 | Unit, Integration, System | `tests/unit/concern-lifecycle.test.ts`, `tests/unit/scheduler.test.ts`, `tests/unit/reflection.test.ts`, `tests/integration/persistence.test.ts` | 共通lifecycle境界、Activity監査、状態遷移 |
| FR-97 | Unit, Integration, Evaluation | `tests/unit/concern-create-model.test.ts`, `tests/unit/concern-create.test.ts`, `tests/integration/persistence.test.ts`, `tests/integration/concern-create.test.ts`, `tests/evaluation/person-knowing-profile-evaluation.test.ts`, `tests/evaluation/concern-lifecycle-evaluation.test.ts` | Concern focusのprofile subject / weights / active Concern不変 / Continuous Drive・Attention layerのprofile評価（profile-name-gap / profile-basic-person / profile-person-concern pair、rubricはname-gap / basic-gap / person-depth / memory-gap / concern） |
| FR-95 | Unit, Integration, System | `tests/unit/experience-integration.test.ts`, `tests/unit/concern-lifecycle.test.ts`, `tests/integration/persistence.test.ts`, `tests/system/tool-loop.test.ts` | Event後のdeactivate review 1回、keep / close、close時だけcreate、Action commit非巻戻し |
| FR-121 | Unit, Integration | `tests/unit/concern-create.test.ts`, `tests/integration/concern-create.test.ts`, `tests/integration/persistence.test.ts` | create / deactivate の active 0 前提、active 0 許容、one-active |
| FR-122 | Unit, Integration | `tests/unit/concern-create.test.ts`, `tests/unit/concern-create-model.test.ts`, `tests/integration/concern-create.test.ts` | selectPolicy → generateWithPolicy の2回呼び出し、deepen / memory / saved-article / exploration-domainの4 policy、seed排他、deepenのparent限定、policyとfocusの非連動 |
| FR-123 | Unit | `tests/unit/concern-lifecycle.test.ts` | deactivate の停滞・退屈・反復シグナルと close reason |
| FR-128 | Unit | `tests/unit/agent-core-procedure.test.ts` | ゴースト定義、問いの非列挙、話題の非強制 |
| FR-129 | Unit, Integration | `tests/unit/reflection-harness.test.ts`, `tests/integration/persistence.test.ts` | state_changes から SelfChange、self_changes / self_change_records、Context 参照 |
| FR-130 | Unit, Integration | `tests/unit/substrate.test.ts`, `tests/integration/persistence.test.ts` | structured substrate、自然言語view、Reflection / Concern Context注入、Agent CoreのTool取得 |
| FR-131 | Unit, Integration | `tests/unit/concern-create.test.ts`, `tests/integration/concern-create.test.ts` | saved-article policyの記事seed、snapshot保存、記事なし・検索失敗時のcreate中止 |
| FR-44 | Unit, Integration, System | `tests/unit/reflection.test.ts`, `tests/unit/reflection-harness.test.ts`, `tests/integration/persistence.test.ts`, `tests/system/tool-loop.test.ts` | ReflectionのReflectorが新規作成を拒否し、deactivate後のcreateはlifecycleが行うこと |
| FR-26 | Unit, System | `tests/unit/scheduler.test.ts`, `tests/system/self-drive-autonomy.test.ts` | idleが探索modeを記録しないこと |
| FR-27 | Unit, System | `tests/system/self-drive-autonomy.test.ts` | 具体対象への着地 |
| FR-28 | Unit | `tests/unit/config-lifecycle.test.ts`, `tests/unit/scheduler.test.ts` | カタログ件数・重複・抽出 |
| FR-66 | Unit | `tests/unit/agent-core-procedure.test.ts` | 自律Eventがユーザー文脈を必須とせず、個体状態・経験から話題を選ぶ指示 |
| FR-31 | Integration | `tests/integration/persistence.test.ts` | Memory の生成・保存 |
| FR-32 | System | `tests/system/tool-loop.test.ts`, `tests/system/invalid-output.test.ts` | 予算・schema・権限・反復の拒否 |
| FR-33 | Contract, System, Unit, Live | `tests/contract/agent-harness.contract.test.ts`, `tests/system/tool-loop.test.ts`, `tests/unit/tools.test.ts`, `tests/live/production-context-user-response.test.ts` | Tool 登録、Event種別ごとの公開、実行 context |
| FR-34 | Contract, Unit | `tests/contract/agent-harness.contract.test.ts`, `tests/unit/tools.test.ts` | Tool 説明と入力 schema |
| FR-35 | Unit, System | `tests/unit/tools.test.ts`, `tests/system/tool-loop.test.ts` | 入力・権限・回数・冪等性・記録 |
| FR-36 | System | `tests/system/tool-loop.test.ts` | Tool Result の同一 loop 返却 |
| FR-37 | Unit, System | `tests/unit/tools.test.ts`, `tests/unit/text-extraction.test.ts`, `tests/unit/experience-integration.test.ts`, `tests/system/invalid-output.test.ts` | 監査保存、Tool投影、Integrationへ渡す経験根拠だけの共通投影 |
| FR-38 | Contract | `tests/contract/agent-harness.contract.test.ts` | Tool 成否と通知判断の非結合 |
| FR-132 | Unit, Contract, Integration, System | `tests/unit/mcp-tools.test.ts`, `tests/unit/config-lifecycle.test.ts`, `tests/contract/mcp-rss-tool-contract.test.ts`, `tests/integration/mcp-rss-composition.test.ts`, `tests/system/mcp-rss-tool-loop.test.ts` | MCPの設定・allowlist・descriptor承認・discovery・既存ToolRegistry契約 |
| FR-133 | Unit, Contract, Integration, System | `tests/unit/feed-tools.test.ts`, `tests/unit/config-lifecycle.test.ts`, `tests/contract/mcp-rss-tool-contract.test.ts`, `tests/integration/mcp-rss-composition.test.ts`, `tests/system/mcp-rss-tool-loop.test.ts` | 設定済みRSS/Atom購読先の読取り、方向性が決まった探索・話題作りでの利用、既存Web Toolとの分担、安全境界 |
| FR-39 | Unit, System | `tests/unit/scheduler.test.ts`, `tests/system/internal-event.test.ts`, `tests/system/self-drive-autonomy.test.ts` | Event-driven な自律起動 |
| FR-40 | Unit, Integration | `tests/unit/scheduled-task-tools.test.ts`, `tests/unit/scheduler.test.ts`, `tests/integration/persistence.test.ts` | Scheduled Task の分離 |
| FR-41 | Unit, Integration | `tests/unit/reflection.test.ts`, `tests/unit/scheduler.test.ts`, `tests/integration/persistence.test.ts` | Reflection の maintenance 処理と固定Session内根拠の検証 |
| FR-42 | Unit, Integration, Live | `tests/unit/reflection-harness.test.ts`, `tests/integration/persistence.test.ts`, `tests/live/ollama-reflection.test.ts` | Reflection の構造化出力、backoff、24時間上限 |
| FR-77 | Unit, Contract, Integration | `tests/unit/reflection-harness.test.ts`, `tests/unit/model-tool-references.test.ts`, `tests/contract/prediction-contracts.test.ts`, `tests/contract/agent-harness.contract.test.ts`, `tests/integration/persistence.test.ts`, `tests/unit/tools.test.ts` | 表示目的のID・局所参照を非露出とし、後続Toolに必要なRuntime発行済み参照だけを限定公開すること |
| FR-114 | Unit, Contract | `tests/unit/tools.test.ts`, `tests/unit/tool-failure-view.test.ts`, `tests/contract/agent-harness.contract.test.ts` | canonical stateとTool失敗分類を自然言語Tool Result viewへ決定論的に投影し、未知enumを元codeへフォールバックすること |
| FR-88, FR-92 | Unit, Contract, System | `tests/unit/domain-contracts.test.ts`, `tests/contract/discord-adapter.contract.test.ts`, `tests/system/discord.test.ts`, `tests/system/observation-gate.test.ts` | Bot間応答はsource投稿へのreply、channelは非mention通常投稿、Bot表示名recipientとBot mention生成は拒否 |
| FR-91 | Unit, System, Integration, Live | `tests/unit/observation-gate.test.ts`, `tests/system/observation-gate.test.ts`, `tests/integration/persistence.test.ts`, `tests/live/ollama-observation-gate.test.ts` | GateのSelf・感情Episode・直近自己発話を含む小さいID-free入力、具体的動機、同意だけのignoreと新しい具体質問のengage、ignoreの監査のみ保存、direct bypass、fail-closed |
| FR-94 | Unit, Contract, System, Integration | `tests/unit/observation-gate.test.ts`, `tests/unit/conversation-memory-context.test.ts`, `tests/contract/discord-adapter.contract.test.ts`, `tests/system/observation-gate.test.ts`, `tests/system/active-conversation-preference.test.ts`, `tests/integration/persistence.test.ts`, `tests/integration/conversation-normal-message.test.ts`, `tests/integration/debug-ui-repository.test.ts`, `tests/integration/conversation-user-reply.test.ts` | Observation Gate、reply commit時だけのConversation開始、永続message対応による再起動後のdirect解決、通常会話メッセージからのConversation開始、現在のAgent自身の通常会話メッセージへの返信だけを許可、humanは過去message・inactive Conversationへも返信でき、participantなら継続・nonparticipantなら返信先送信者との新Conversation、botの返信は既存制限、Conversation MemoryのRAGと同じ相手の直近最大4発話だけの短期対話view、active Conversation row再利用 |
| FR-125 | Unit, System, Integration | `tests/unit/peer-conversation-branch.test.ts`, `tests/unit/conversation-tree.test.ts`, `tests/system/active-conversation-preference.test.ts`, `tests/integration/persistence.test.ts`, `tests/integration/conversation-branch.test.ts`, `tests/integration/conversation-normal-message.test.ts`, `tests/integration/conversation-runtime-model.test.ts`, `tests/integration/conversation-user-reply.test.ts` | 2人の参与者、交互発言、root、途中分岐禁止、第三者の新規Conversation開始、通常会話メッセージへの返信（現在のAgent自身の通常会話メッセージに限る）で新規Conversation開始、通常会話から始まった会話の後の継続と分岐、最後のメッセージだけの分岐、分岐先のrootを分岐元の最後のメッセージとすること、最後の送信者と第三者のpairを作ること、pairの参与者であるAgentだけが新しいConversationを開始すること（分岐元のConversationが属するAgentとは別のAgentでもよい）、他AgentのConversationにparticipantとして含まれる場合はそのrowを継続せず、activeな通常会話開始または通常の分岐規則に従うこと、元のConversationと同じpairの新しいConversationへは直接分岐できないこと（別のpairを経由した再到着は許可）、humanの返信は最後のmessageかどうかとactive/inactiveを問わず、participantなら同じConversationを継続・inactiveをactiveに戻し、participantでなければ返信先messageの送信者とhumanのpair、そのmessageをrootとする新しいactiveなConversationを開始し、botにはこの例外を適用しないこと、response turn 15、burst 5/30分、active数（bot-botのみ）、24時間TTL、human会話の対象外、counter backfill |
| FR-126 | Unit, Integration | `tests/unit/idle-conversation-gate.test.ts`, `tests/integration/persistence.test.ts` | idle前のID-free候補、ignore / initiate / resume、次発言者条件、candidateIndex、thread、counterpart、turn、cooldown、statusの解決、通常選択肢の維持 |
| FR-127 | Unit, System, Integration | `tests/unit/message-queue.test.ts`, `tests/system/observation-gate.test.ts`, `tests/integration/persistence.test.ts` | 受信cooldownのAgent Core前遅延、他のdue Eventの処理、TTL進行、burst cooldown、observed root / re-rooted direct replyのcounterpart解決 |
| FR-78 | Unit, Integration, System | `tests/unit/reflection-evidence-resolver.test.ts`, `tests/integration/persistence.test.ts`, `tests/system/reflection-partial.test.ts` | Formationの固定batch制約、Hybrid Retrieval根拠、未支持no-op、技術失敗だけのbatch再試行 |
| FR-82 | Unit, Live | `tests/unit/experience-integration.test.ts`, `tests/live/ollama-experience-integration-replay.test.ts` | Event Experience必須、Memory no-op、対象別の最小viewとJSON schema、shiro保存Runのread-only replay |
| FR-79 | Unit, Integration, System | `tests/unit/memory-reconciliation.test.ts`, `tests/unit/reflection-evidence-resolver.test.ts`, `tests/system/reflection-partial.test.ts` | cluster化されたanchor単位の更新、後続Event制約、種別別の変更制限、split |
| FR-80 | Unit, Contract | `tests/unit/reflection-harness.test.ts`, `tests/contract/agent-harness.contract.test.ts` | Reflection固定入力・構造化出力のID非露出と、Tool Resultに限った必要最小限の参照 |
| FR-81 | Unit, Integration, System | `tests/unit/reflection-evidence-resolver.test.ts`, `tests/integration/persistence.test.ts`, `tests/system/reflection-partial.test.ts` | 分類、cursor進行、競合再評価、call予算、resolver監査 |
| FR-45 | Unit, System, Contract | `tests/unit/scheduler.test.ts`, `tests/system/internal-event.test.ts`, `tests/contract/agent-harness.contract.test.ts` | idleのno-external拒否、再開間隔、夜間idle抑制 |
| FR-48 | System | `tests/system/prediction-loop.test.ts` | 応答後の予測、1ターン遅れの誤差評価 |
| FR-49 | Contract | `tests/contract/prediction-contracts.test.ts` | 1 callの予測・評価・remember・G3判断 |
| FR-50 | Contract, System | `tests/contract/prediction-contracts.test.ts`, `tests/system/prediction-loop.test.ts` | 感情評価非出力とMainAgentのAssessment確定 |
| FR-51 | System | `tests/system/g3-event.test.ts` | G3別DeepAgent、遅延、memoryIntents |
| FR-52 | System | `tests/system/g3-event.test.ts` | MainAgent再判断、G3の通知例外 |
| FR-53 | Integration | `tests/integration/background-experience.test.ts` | 別Store、不変、起動中の上書きなし |
| FR-54 | Unit, Integration | `tests/unit/background-experience.test.ts`, `tests/integration/background-experience.test.ts` | Schema、AI/if001プロフィール、段階、共有経験の不在、実在人物、分布 |
| FR-86 | Integration | `tests/integration/background-experience.test.ts` | 対象AgentのBackground Experienceだけを置換し、会話Memoryを保持する |
| FR-87 | Unit | — | 自律探索のappraisalが前向きな感情へ丸めない |
| FR-55 | Unit, Integration | `tests/unit/retrieval-service.test.ts`, `tests/integration/persistence.test.ts` | 共通rankingとadapter |
| FR-56 | Unit | `tests/unit/memory-write-service.test.ts` | MemoryIntent targetをMemory kindに限定する |
| FR-57 | Unit, Integration | `tests/unit/memory-write-service.test.ts`, `tests/integration/persistence.test.ts` | create/update/no-op、version、直接INSERT不在 |
| FR-58 | System | `tests/system/memory-update-event.test.ts`, `tests/system/g3-event.test.ts` | 専用Handler、LLMなし、G3はMainAgentのrememberで適用 |
| FR-59 | System | `tests/system/memory-update-event.test.ts`, `tests/system/g3-event.test.ts` | 優先順位、強制中断なし |
| FR-60 | System, Integration | `tests/system/reflection-partial.test.ts`, `tests/integration/persistence.test.ts` | status、blocked、失敗対象の再試行 |
| FR-61 | System, Integration | `tests/system/memory-update-event.test.ts`, `tests/integration/persistence.test.ts` | intentIndex冪等、部分commit禁止 |
| FR-62 | Unit, Contract | `tests/contract/prediction-contracts.test.ts` | predictionContextの内容と所有権 |
| FR-63 | Contract, System | `tests/contract/prediction-contracts.test.ts`, `tests/system/prediction-loop.test.ts` | deadline、call予算、失敗時の継続 |
| FR-64 | Contract, System | `tests/contract/prediction-contracts.test.ts`, `tests/system/prediction-loop.test.ts` | 予測出力にMemory候補を含めないこと、予測Loopが独立して動くこと |
| FR-67 | Unit | `tests/unit/agent-core-procedure.test.ts` | idleの未返信を待機理由にしないこと、Concern作成位置 |
| FR-70 | Unit | `tests/unit/prediction-layer-prompt.test.ts`, `tests/unit/agent-core-procedure.test.ts` | futureProximity・Memoryフォロー・一度に一つの質問・Background Experience境界のprompt |
| FR-75 | Unit | `tests/unit/experience-integration.test.ts` | Tool Resultの明示投影とEvent Experience根拠 |
| FR-85 | Unit | `tests/unit/domain-contracts.test.ts` | Agent Core出力をActionに限定し、直接更新を拒否する |
| FR-96 | Unit | `tests/unit/prediction-layer-prompt.test.ts` | G3 findingとhypothesisの区別、predictionContextの補助信号扱い |
| FR-115 | Contract | `tests/contract/agent-core-prompt-view.test.ts` | boundedなprompt viewと完全Recordの非複写 |
| FR-65 | Contract | `tests/contract/structured-output-description.test.ts` | 通常Ollama/DeepAgentのdescription付きJSON Schema |

### Non-functional requirements

| 要件 | レベル | テストファイル | 主な検証 |
|---|---|---|---|
| NFR-1 | Unit, Integration, System | `tests/integration/persistence.test.ts`, `tests/system/multi-bot.test.ts`, `tests/unit/memory-context.test.ts` | Agent 所有権と分離 |
| NFR-2 | Unit | `tests/unit/reflection.test.ts` | Self 変更の根拠 |
| NFR-3 | Unit, Integration | `tests/unit/memory-context.test.ts`, `tests/integration/persistence.test.ts` | Context の件数・長さ・token 上限 |
| NFR-4 | Contract, Unit | `tests/contract/agent-harness.contract.test.ts`, `tests/unit/reflection-harness.test.ts`, `tests/unit/memory-context.test.ts` | 4,500 / 8,000 token の境界 |
| NFR-5 | Contract, System, Unit | `tests/contract/agent-harness.contract.test.ts`, `tests/system/tool-loop.test.ts`, `tests/unit/ollama-provider.test.ts` | model call・Tool call・deadline |
| NFR-21 | Unit, System, Integration | `tests/unit/execution-budget.test.ts`, `tests/system/tool-loop.test.ts`, `tests/system/reflection-partial.test.ts` | RAG / LLM / token / 並列数の集計、RAG 1,000未満、軽量LLM 100未満、上限時の部分成功・no-op |
| NFR-22 | Unit, Contract, System | `tests/unit/runtime-decision-boundary.test.ts`, `tests/contract/agent-harness.contract.test.ts`, `tests/system/reflection-partial.test.ts` | 自然言語判断のLLM委譲、ID・時刻・範囲・閾値・RAG・cluster化のRuntime処理 |
| NFR-6 | Unit, Integration | `tests/unit/scheduler.test.ts`, `tests/integration/persistence.test.ts` | claim・lease・retry |
| NFR-7 | Integration, Evaluation, Unit | `tests/integration/persistence.test.ts`, `tests/evaluation/evaluation-runner.test.ts`, `tests/unit/operations.test.ts` | 監査記録と artifact |
| NFR-8 | Integration, Live | `tests/integration/persistence.test.ts`, `tests/unit/experience-integration.test.ts`, `tests/live/production-context-user-response.test.ts`, `tests/live/ollama-experience-integration-replay.test.ts` | MainAgentの一括commitとmemory-updateの分離、Integration対象別の部分成功 |
| NFR-9 | Contract, System | `tests/contract/message-queue.contract.test.ts`, `tests/system/runtime-terminal.test.ts`, `tests/system/recovery.test.ts` | retry・冪等性・Outbox |
| NFR-10 | Unit, Contract, Integration | `tests/unit/agent-send.test.ts`, `tests/contract/message-queue.contract.test.ts`, `tests/integration/persistence.test.ts` | lock・version・TTL・rate limit・Conversation turn / active / cooldown |
| NFR-11 | Integration | `tests/integration/persistence.test.ts`, `tests/integration/reset-runtime.test.ts` | 現行 schema のみの保持 |
| NFR-12 | Unit, Integration | `tests/unit/debug-ui.test.ts`, `tests/unit/debug-ui-person-knowing-profile.test.ts`, `tests/integration/debug-ui-repository.test.ts` | 読取り専用 Debug UI、profile指標、self / relationshipのaspect別表示と根拠Event |
| NFR-13 | Unit, Contract, Evaluation | `tests/unit/config-lifecycle.test.ts`, `tests/unit/logger.test.ts`, `tests/evaluation/evaluation-runner.test.ts` | secret の非表示 |
| NFR-14 | Unit | `tests/unit/memory-context.test.ts`, `tests/contract/prediction-contracts.test.ts` | predictionContextと背景経験の所有権・budget |
| NFR-15 | Unit, Integration | `tests/unit/memory-write-service.test.ts`, `tests/integration/persistence.test.ts` | 直列化、version、冪等性 |
| NFR-16 | Contract, System | `tests/contract/prediction-contracts.test.ts`, `tests/system/prediction-loop.test.ts` | deadline、試行回数、call予算、失敗分離 |
| NFR-17 | Integration, System | `tests/system/memory-update-event.test.ts`, `tests/system/reflection-partial.test.ts`, `tests/integration/persistence.test.ts` | 監査記録と再試行 |
| NFR-18 | System | `tests/system/memory-update-event.test.ts`, `tests/system/g3-event.test.ts` | user-message優先、下位Eventの開始抑制 |
| NFR-19 | Unit, Integration | `tests/unit/background-experience.test.ts`, `tests/integration/background-experience.test.ts` | YAML検証、段階順序、AI/if001プロフィール、共有経験不在、実在人物、分布、非上書き |
| NFR-20 | Contract | `tests/contract/structured-output-description.test.ts` | G1/G2、G3、MainAgentのdescription保持 |
| NFR-23 | Unit, Contract | `tests/contract/structured-output-description.test.ts` | function calling schema、未知fieldの射影、必須field・enum・制約の不正の拒否 |

### Acceptance criteria

| 要件 | レベル | テストファイル | 主な検証 |
|---|---|---|---|
| AC-1 | System, Unit | `tests/system/invalid-output.test.ts`, `tests/unit/domain-contracts.test.ts` | schema・境界・非 commit |
| AC-24 | Unit, Contract | `tests/contract/structured-output-description.test.ts` | function argumentsだけを構造候補とし、余分なfieldを破棄しつつ不正な既知fieldを拒否する |
| AC-2 | Live | `tests/live/ollama-user-response.test.ts`, `tests/live/ollama-reflection.test.ts` | 実 Ollama の応答と repair |
| AC-3 | Live | `tests/live/production-context-user-response.test.ts` | production-like E2E |
| AC-4 | Evaluation | `tests/evaluation/evaluation-runner.test.ts` | paired live evaluation |
| AC-5 | System, Unit | `tests/system/tool-loop.test.ts` | Event種別ごとのTool公開と実行拒否 |
| AC-6 | Unit, Contract, Integration, System, Evaluation | `tests/unit/reflection.test.ts`, `tests/unit/reflection-harness.test.ts`, `tests/contract/agent-harness.contract.test.ts`, `tests/integration/persistence.test.ts`, `tests/system/tool-loop.test.ts`, `tests/evaluation/evaluation-runner.test.ts` | Desire Selectorと Reflection 新規Concern |
| AC-7 | Unit | `tests/unit/scheduler.test.ts` | idle の沈黙・通知後の再開と通常経路 |
| AC-8 | Unit | — | 共通の社会基盤と質問しない選択 |
| AC-9 | Unit | `tests/unit/agent-core-procedure.test.ts` | 実効system prompt 4,500 |
| AC-10 | Unit | `tests/unit/agent-core-procedure.test.ts` | Event種別ごとのskillルーティング |
| AC-11 | Contract, System | `tests/contract/prediction-contracts.test.ts`, `tests/system/prediction-loop.test.ts` | 予測、1ターン遅れ、感情評価非出力 |
| AC-12 | Unit, Integration | `tests/unit/memory-write-service.test.ts`, `tests/integration/persistence.test.ts` | create/update/no-op、version、直接INSERT不在 |
| AC-13 | System | `tests/system/memory-update-event.test.ts` | LLMなし、専用Handler、冪等性、部分commit禁止、user-message優先 |
| AC-14 | Integration | `tests/integration/background-experience.test.ts` | 別Store、不変、共有経験不在、共通Retrieval |
| AC-15 | System, Integration | `tests/system/reflection-partial.test.ts`, `tests/integration/persistence.test.ts` | 対象別status、blocked、再試行 |
| AC-16 | System | `tests/system/g3-event.test.ts` | G3別DeepAgent、遅延、再判断、通知例外 |
| AC-17 | Contract | `tests/unit/memory-intent.test.ts`, `tests/contract/prediction-contracts.test.ts` | Memory kind限定、Patch/Concern経路 |
| AC-18 | Contract, System | `tests/contract/prediction-contracts.test.ts`, `tests/system/prediction-loop.test.ts` | ownership、budget、旧後処理不在、call予算 |
| AC-19 | Contract | `tests/contract/structured-output-description.test.ts` | 通常OllamaとDeepAgentのdescription伝播 |
| AC-27 | Unit, Contract, Integration | `tests/unit/debug-ui.test.ts`, `tests/contract/discord-adapter.contract.test.ts`, `tests/integration/persistence.test.ts` | メッセージ単位node、message_relationsの親辺、親不明root、Conversation statusとEvent traceを持つConversation Tree |
| AC-38 | Unit, Integration, System | `tests/unit/conversation-tree.test.ts`, `tests/integration/conversation-tree.test.ts`, `tests/integration/conversation-branch.test.ts`, `tests/integration/conversation-normal-message.test.ts`, `tests/integration/conversation-runtime-model.test.ts`, `tests/integration/conversation-user-reply.test.ts`, `tests/integration/persistence.test.ts`, `tests/system/active-conversation-preference.test.ts` | Conversation TreeのCT-1〜CT-11 |
| AC-39 | Unit, Integration | `tests/unit/concern-create.test.ts`, `tests/integration/concern-create.test.ts` | 保存済みWeb記事seedの受け渡し、snapshot保存、記事なし・検索失敗時のcreate中止 |
| AC-40 | Unit, Integration | `tests/unit/concern-create.test.ts`, `tests/integration/concern-create.test.ts` | 4 policyの排他、deepenだけがparentをseedに使うこと、共通Contextと選択したseed Contextだけを生成へ渡し、他のseed Contextは渡さないこと |
| AC-41 | Unit, Contract, Integration, System | `tests/unit/mcp-tools.test.ts`, `tests/unit/config-lifecycle.test.ts`, `tests/contract/mcp-rss-tool-contract.test.ts`, `tests/integration/mcp-rss-composition.test.ts`, `tests/system/mcp-rss-tool-loop.test.ts` | MCPの承認済みToolだけの登録、既存Tool契約への適合、失敗・秘密・capability境界 |
| AC-42 | Unit, Contract, Integration, System | `tests/unit/feed-tools.test.ts`, `tests/unit/config-lifecycle.test.ts`, `tests/contract/mcp-rss-tool-contract.test.ts`, `tests/integration/mcp-rss-composition.test.ts`, `tests/system/mcp-rss-tool-loop.test.ts` | 設定済みRSS購読先、初期値、URL・redirect・XML境界、方向性のある利用場面、自動入力しないこと |

FR-48〜FR-64、FR-71〜FR-74、NFR-14〜NFR-19、AC-11〜AC-18は追加設計の受入要件である。対応するtest fileは実装時に追加するため、実装完了まではtrace_checkで未参照の警告が残る。

## Standard verification

DBや外部modelを必要としない標準suite:

```sh
pnpm typecheck
pnpm lint
pnpm test
pnpm test:system
pnpm test:evaluation
```

隔離PostgreSQLを使うintegration suite:

```sh
node --env-file=.env.db.test ./node_modules/vitest/vitest.mjs run --config vitest.integration.config.ts --passWithNoTests
```

実Ollamaと隔離PostgreSQLを使うlive suite:

```sh
pnpm test:live
```

`pnpm verify`はtypecheck、lint、unit / contract、integration、system、evaluationを順に実行するが、live suiteは含まない。DB schema変更時は`pnpm db:generate`でmigrationを生成し、隔離schemaで検証してから、明示的な許可を得て共有DBへ`pnpm db:migrate`を適用する。

## Conversation Tree test cases

| ID | 内容 |
|---|---|
| CT-1 | 同じ外部メッセージはAgentごとに複数nodeにせず、1nodeに処理traceを集約する |
| CT-2 | 複数rootと親不明rootをforestとして表示する |
| CT-3 | 3人の参与者を持つConversationを作らない |
| CT-4 | user-botをactive Conversation数に含めない |
| CT-5 | inactiveなConversationのメッセージを表示し、active数に含めず、botは継続・分岐させず、humanは返信できる |
| CT-6 | 同じpairの独立したConversationは分岐ではなく、user-botもbot-botも並存できる |
| CT-7 | userの通常会話メッセージからuser-bot Conversationを開始し、同じメッセージを2つのrootとして共有する |
| CT-8 | botの通常会話メッセージへのuser返信とbot応答で、bot-user Conversationを開始する |
| CT-9 | botの通常会話メッセージへのbot返信で、bot-bot Conversationを開始する |
| CT-10 | botの分岐は最後のメッセージへの第三者の返信だけ。participantの最後への返信は継続し、元のConversationと同じpairの新しいConversationへは直接分岐しない。humanは任意のmessage・active状態で返信できる |
| CT-11 | 第三者の最後への返信は、最後の送信者と第三者のpairを作る。最後のメッセージをrootとし、通常会話起点・複数turn後・分岐後の継続、別pairを経由した同じpairへの再到着、humanの過去messageへの返信も扱う |

## Release conditions

Conversation変更では、ConversationがGoal / mode / Goal Compositionを持たず、thread、counterpart、root、turn、burst、cooldown、statusだけを保持することをunit / integrationで確認する。Conversationは2人の参与者が交互に発言し、途中で分岐せず、第三者が最後のメッセージから新しい2人会話を開始できることを確認する。通常会話メッセージへの返信でも新しい2人会話を開始できることを確認する。botの分岐は最後のメッセージからだけ行い、分岐先のrootは最後のメッセージとし、元のConversationと同じpairの新しいConversationへは直接分岐せず、最後の送信者と第三者のpairへ分岐できることを確認する。別のpairを経由して同じpairのConversationへ再到着できることも確認する。humanは最後のメッセージでないmessageやinactiveなConversationにも返信でき、participantなら同じConversationを継続・active化し、participantでなければ返信先messageの送信者とのpairでそのmessageをrootとする新しいactiveなConversationを開始することを確認する。active Conversation数はbot-bot Conversationだけを数え、user-bot Conversationを含めない。idleではIdleConversationGateの`ignore | initiate | resume`、resume時の次発言者が自分・24時間以内・maxTurns未満・cooldown外、Conversation単位のcandidateIndex、counterpart_subject_id解決を確認する。外部発話は既定2文以内・120文字以内、1メッセージ1論点、質問最大1件、長文例外の条件をprompt / skill testで確認する。peer directのcooldownはAgent Core前のQueueで遅延し、他のdue Eventを止めず、TTLが進むことを確認する。

- 変更範囲に対応する自動suiteがすべて成功する。
- schema、migration、repository、prompt、文書の用語と不変条件が一致する。
- 不正出力、provider失敗、DB失敗の経路が部分commitを残さない。
- 旧互換経路をtestのためだけに残していない。
- Conversation Memoryへの直接INSERTがなく、MemoryWriteServiceとversion楽観ロックを経由している。
- predictionEvaluation、memory-update Event、Background Experience、Reflectionの部分成功が対応するsuiteで検証されている。
- 実model対応を変更した場合はLive Ollamaとproduction-like E2Eを実行する。
- 行動差を主張する場合は、反復paired live evaluation artifactと集計を保存する。
# EmotionEpisodeの動力学

- 感情評価の最大3件、解消の最大5件、強度1〜5、同一対象・感情・原因の統合、別原因の保持をunit testで検証する。保存強度は0〜100である。
- RuntimeがEventごとに感情評価・解消を適用し、Episodeを統合・減衰・解消・残響へ移すことをunit / system testで検証する。
- 作動集合を最大5件選び、対象一致を優先し、Attention候補・Desire Selector入力・Agent Coreの感情viewでその集合が使われることをunit testで検証する。expressionPolicyは別のunit testで検証する。
- ProcessStateが反復から対象付きboredomを作り、受け身のやり取りだけではangerを作らないことをunit testで検証する。
- Experience Integrationの出力schemaが旧Mood fieldを拒否すること、Reflection SelfのskillがMoodを参照しないことをunit testで検証する。
