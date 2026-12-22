# 分析レポート：prediction-error-design 再精査（2026-10-25）

## 対象

| 項目 | 内容 |
|---|---|
| 段階 | spec-review（`spec/prediction-error-design.md` 改訂版） |
| 基準 | 既存の概念設計、実装設計、`docs/D2/REQUIREMENTS.md`、`docs/D2/ARCHITECTURE.md`、`docs/D2/AGENT_MOTIVATION_MODEL.md`、`docs/work/notes/prediction_error.md` |
| 照合した成果物 | `spec/prediction-error-design.md`、既存spec、docs、実装（AgentRuntime、Scheduler、Reflection、Memory検索、Event transaction、Tool、State Patch）、関連テスト |
| 対象のコミット | 未コミット |

## 要約

| 重大度 | 件数 |
|---|---|
| CRITICAL | 2 |
| HIGH | 5 |
| MEDIUM | 6 |
| LOW | 2 |

機械検査：ERROR 0 件 / WARN 32 件 / INFO 4 件。WARNは新C-30〜C-61がまだ下流docsから参照されていないため。

## 結論

前回より、目的との整合性は大きく改善している。予測誤差から app appraisal、Meaning / Feeling、誤差低減のDesire、Action、Memory更新、次の予測という循環が定義され、非迎合、no-op、誤った記憶更新も許容されている。RAGとMemory書込みの共通化も方向として正しい。

一方で、Eventとtransactionの境界が既存実装と衝突している。特に、MemoryUpdate EventとReflection Eventの二層化により、既存の「Action・State Patch・Memory・Outboxを一つのtransactionで確定する」保証と、Reflectionの原子的なcommitが崩れる可能性がある。また、MainAgentの既存`remember`/Patch、`RecentExperience`、`EventAssessment`と新しい`memoryUpdates`、`actionEffects`、`actionExpectation`が重複している。

実装前に、次の3点を決める必要がある。

1. どのMemory更新をuser-message Eventのtransactionに含め、どれをmemory-update Eventへ分けるか。
2. ReflectionのMemory更新とSelf / Relationship / Concernの更新を、同じtransactionにするか、補償処理を持つ二段階にするか。
3. MainAgentの既存出力（`remember`、`patch`、`desire`）と新しい出力（`memoryUpdates`、`actionExpectation`、`actionEffects`）をどう統合するか。

## 方針反映（2026-10-29）

ユーザーの判断を受けて、次のように整理した。

| 指摘 | 反映後 |
|---|---|
| CRITICAL #1 Reflectionの原子性 | 同一DB transactionは必須としない。Memory、Self、Relationship、Concernごとのpending / completed / failed、冪等性、再試行、Memory更新後のstate更新順を定義。CRITICALからHIGHへ下げる |
| CRITICAL #2 MainAgentの二重transaction | 解消。MainAgentのrememberはそのEventの応答transaction、G1/G2/G3/ReflectionのMemoryIntentはmemory-update Eventで適用する |
| HIGH #5 MainAgent入出力の重複 | 解消。actionExpectationはdesire、actionEffectsはRecentExperience、memoryUpdatesはrememberとMemoryIntentへ統合する |
| HIGH #3 memory-update Eventの実行主体 | 未解決。専用Handlerか汎用internal Event handlerかを決める |
| HIGH #4 既存Memory書込み経路 | 未解決。旧INSERTをMemoryWriteServiceへ移行する |
| HIGH #6 二重appraisal | 未解決。Prediction EvaluationとEventAssessment / Feelingの関係を決める |
| HIGH #7 Memory更新の競合 | 未解決。versionまたはEvent順序の保証が必要 |
| MEDIUM #8 監査tableの重複 | 未解決。prediction_records / g3_tasks / memory_mutationsを既存Run/Event/StateChangeへ寄せるか決める |
| MEDIUM #13 仕様の過剰さ | 未解決。payload/tableはARCHITECTUREへ移す |

改訂後の実質的な残件は、Event handler、旧Memory書込みの移行、Prediction EvaluationとAssessmentの統合、Memory version、監査tableの整理である。

## 残るCRITICAL/HIGH（2026-10-29）

| # | 重大度 | 矛盾・指摘 | 根拠 | 解消に必要なこと |
|---|---|---|---|---|
| R2 | CRITICAL | 既存NFRは「通常Interactionに必要なLLM call数を増やさない」としているが、新C-34はG1/G2の追加LLM callを導入する。ユーザーは例外を承認済みだが、docsは未更新。 | `docs/D2/REQUIREMENTS.md:75`、新spec C-34、18章 | NFRを例外付きで更新する。G1/G2のcall予算とdeadlineを要件化する |
| R3 | HIGH | ReflectionのMemory更新とSelf / Relationship / Concern更新を別transactionにし、部分成功を許容する方針は、既存のReflectionの原子的commitと実装が一致しない。 | 新spec C-64、11.5、14章、`src/infrastructure/persistence/postgres-reflection.ts`のcommit | 部分成功の状態、冪等性、再試行、更新順を実装・test・docsへ反映する。NFR-8との関係を明記する |
| R4 | HIGH | memory-update EventはLLMを呼ばないEventだが、既存AgentRuntimeは1 EventにつきAgentHarnessを実行してActionを返す。実行主体、queue、lease、retry、user-message優先の中断方式が未定義。 | 新spec C-59、C-61、5.4、11.4、`src/application/agent-runtime.ts`の`#serialize`、`src/application/scheduler.ts` | 専用MemoryEventHandlerか汎用internal Event handlerを決め、優先度・中断・lease・retryを既存基盤と共通化する |
| R5 | HIGH | 既存のMemory書込みは、AgentRuntimeのremember、Reflectionの直接INSERT、EventTransactionのINSERTに分かれている。新C-55は単一MemoryWriteServiceを要求するが、旧経路の移行・削除が未定義。 | 新spec C-55、11.2、`src/infrastructure/persistence/postgres-runtime-persistence.ts:36`、`event-transaction.ts`、`postgres-reflection.ts` | 3経路をMemoryWriteServiceへ移行し、旧INSERTを削除する。二重書込みを防ぐtestを追加する |
| R6 | HIGH | MemoryWriteServiceのupdateにversion・楽観ロックがない。memory-update EventとReflectionが同じMemoryを更新すると、lost updateや後勝ちが起きる。 | 新spec 11.4、11.5、`src/infrastructure/persistence/schema.ts`のmemories、`src/domain/contracts.ts:183` | Memory version、Event順序、競合時の再検索・no-opを定義する |
| R7 | HIGH | G1/G2の`evaluations`（surprise、interpretation、uncertainty、attribution）と、既存の`EventAssessment`（meaning / feeling）が別の appraisal として並ぶ。予測誤差がFeelingへどう変換されるかが未定義。 | 新spec 6.3、7.3、`src/domain/contracts.ts:70-78`、`docs/D2/AGENT_MOTIVATION_MODEL.md:125` | G1/G2評価をMainAgentのAssessmentへの入力に限定し、Feelingを二重に作らない規則を定義する |
| R8 | HIGH | memory-update Eventのintentでtargetがrelationshipまたはconcernの場合、MemoryWriteServiceは「MainAgentのPatchまたはConcern提案へ渡す」とするが、memory-update EventからMainAgentへ渡すEvent連鎖が未定義。 | 新spec 11.2、11.4、5.4 | relationship / concernのintentをMainAgent Eventへ変換する経路を定義する。またはMemoryUpdate Eventの対象外にする |
| R9 | HIGH | G3は`remember`（MemoryIntent）を返すが、MainAgentの`predictionContext`は「G3の要約」しか持たない。G3のMemoryIntentがMainAgentへ渡らず、失われる可能性がある。 | 新spec 8.4、12章 | predictionContextにG3のremember/MemoryIntentを含める。またはG3が直接memory-update Eventを発行する |
| R10 | HIGH | G1/G2の応答後Memory更新は、ARCHITECTUREが削除した「Interactionごとのcontinuity / memory分割後処理」に近い。新specは予測・誤差評価として正当化するが、旧後処理との違いがdocsに未反映。 | `docs/D2/ARCHITECTURE.md:208`、新spec 5.1、5.4、11.4 | G1/G2は予測・誤差評価であり、旧continuity/memory分割後処理ではないとARCHITECTUREへ明記する。Memory書込みはMemoryWriteServiceに限定する |

## 解消済み

- C-10を「会話由来Memoryと背景経験を別Storeに保持する」へ修正した。概念設計§12、実装設計§5.3、§16、§17にも背景経験Storeと共通Retrievalを反映した。

- MainAgentのMemory更新を応答transactionに残し、G1/G2/G3/ReflectionのMemoryIntentをmemory-update Eventへ分ける方針を明記した。
- `actionExpectation` / `actionEffects` / `memoryUpdates`を削除し、`desire` / `RecentExperience` / `remember`（MemoryIntent）へ統合した。
- Reflectionの同一DB transaction必須を外し、対象別status、冪等性、再試行、更新順を追加した。
- 予測ID・意味タグ・predictionKeyを削除し、自然言語のRAGとMemoryIntentで更新対象を取得する形にした。

## 推奨採用（2026-10-29）

R3〜R10の推奨をspecへ反映した。

| 指摘 | 反映 |
|---|---|
| R2 NFRのLLM call例外 | C-70に追加。G1/G2の追加callをNFRの例外とし、call予算とdeadlineを持つ。docs更新は残る |
| R3 Reflectionの部分成功 | C-68を追加。reflection plan、Memory/Self/Relationship/Concernのpending/completed/failed/blocked、Memory更新後のstate更新、失敗対象だけの再試行を明記 |
| R4 memory-update Eventの実行主体 | C-69を追加。専用MemoryUpdateHandler、AgentHarnessを使わない、user-message優先の協調的スケジューリング、強制中断なし、reflectionのbatch分割を明記 |
| R5 既存Memory書込み経路 | C-67を追加。MemoryWriteServiceをDB gatewayとし、transaction client、旧INSERT削除、直接INSERT禁止を明記 |
| R6 Memory更新の競合 | C-67にMemory version、楽観ロック、Agent単位の直列処理、競合時の再検索/no-opを追加 |
| R7 Prediction EvaluationとFeeling | C-65を追加。G1/G2はpredictionEvaluationのみを返し、Feelingを出力しない。Meaning / FeelingはMainAgentだけが確定 |
| R8 relationship / concernの経路 | C-66を追加。MemoryIntentのtargetをMemory kindに限定し、Relationship / Concernは既存Patch / Concern Proposalへ渡す |
| R9 G3のremember | C-66に追加。G3のmemoryIntentsをpredictionContextに含め、MainAgentが採用・不採用を決める |
| R10 旧後処理との整合 | C-70と18章に追加。予測Loopは旧continuity / memory分割後処理ではないと明記 |

残る未決は、Memory version競合時の再検索回数、G3 memoryIntentsの採用基準、MemoryUpdateHandlerのqueue/lease実装、旧INSERT削除の移行手順、NFRの具体値、ARCHITECTUREへの注記である。

## 指摘

| # | 重大度 | 観点 | 内容 | 根拠 | 直す側の候補 |
|---|---|---|---|---|---|
| 1 | CRITICAL | A / D | ReflectionのMemory更新をmemory-update Eventへ分離し、Self / Relationship / ConcernはReflection自身のcommitに残すため、両者の原子性が崩れる。Memoryだけ更新され、Self / Relationshipが失敗する状態を許容するのか、補償するのかが未定義。既存ReflectionはstateとMemoryを一つのtransactionで更新している。 | `spec/prediction-error-design.md` 11.5、14章、`src/infrastructure/persistence/postgres-reflection.ts`のcommit、`docs/D2/REQUIREMENTS.md:166` NFR-8 | 上流（Reflectionのtransaction境界を決める）／実装（同一transactionまたは補償処理） |
| 2 | CRITICAL | A / D | MainAgentのMemory更新を既存の`remember`/Patchで行うのか、memory-update Eventで行うのかが曖昧。前者はAction・State・Memory・Outboxの一括transaction、後者は別Event・別transactionになる。同じMemory書込みに2つのtransaction境界ができる。 | 新spec 5.1、11.2、11.4、12章、`src/infrastructure/persistence/postgres-runtime-persistence.ts:36`、`docs/D2/REQUIREMENTS.md:166` NFR-8 | 上流（どちらを正規経路にするか決める）／実装（既存commitへ統合） |
| 3 | HIGH | A / D | memory-update EventはLLMを呼ばないEventとして定義されているが、AgentRuntimeは1 EventにつきAgentHarnessを実行してActionを返す構造である。LLMなしのEventをどこで処理するか、Schedulerのlease/retryに載せるかが未定義。 | 新spec 5.4、11.4、`src/application/agent-runtime.ts`、`src/application/scheduler.ts` | 実装（専用MemoryEventHandlerまたは汎用internal Event handler）／下流（ARCHITECTUREに実行主体を書く） |
| 4 | HIGH | D / 残存処理 | 既存のMemory書込みは、AgentRuntimeの`remember`、Reflectionの直接INSERT、EventTransactionのINSERTに分かれている。新specはMemoryWriteServiceへ集約するが、既存経路を削除・移行する計画がない。古い書込み経路が残る。 | `src/infrastructure/persistence/postgres-runtime-persistence.ts:36`、`src/infrastructure/persistence/event-transaction.ts`、`src/infrastructure/persistence/postgres-reflection.ts`、新spec 11.2 | 実装（全書込みをMemoryWriteServiceへ移行し、旧INSERTを削除） |
| 5 | HIGH | D / 過剰 | MainAgentの既存出力と新出力が重複する。`remember`と`memoryUpdates`、`desire`と`actionExpectation`、`RecentExperience`のAction結果と`actionEffects`が同じ役割を持つ。Schemaとpromptが膨らみ、どちらが正規か分からなくなる。 | `src/infrastructure/agent/deep-agent-harness.ts`のflat schema、`src/domain/contracts.ts:285-309`、`src/domain/contracts.ts:200-218` RecentExperience、新spec 7.3、12章 | 下流（正規の入出力を一つに決める）／実装（既存fieldへ統合） |
| 6 | HIGH | A / D | G1/G2の`evaluations`（surprise、interpretation、uncertainty、attribution）と、既存の`EventAssessment`（meaning / feeling）が別の appraisal になる。予測誤差の解釈とAgentのMeaning / Feelingの関係が定義されず、二重評価になるおそれがある。 | `src/domain/contracts.ts:70-78`、`docs/D2/AGENT_MOTIVATION_MODEL.md:125`、新spec 6.3、7.3 | 上流（Prediction EvaluationとAssessmentの関係を定義）／下流（片方を参照に統一） |
| 7 | HIGH | D / 実装 | MemoryWriteServiceのupdateにversion・楽観ロックがない。memory-update EventとReflection Eventが同じMemoryを更新すると、後勝ちやlost updateが起きる。既存Memoryにもversion列がない。 | 新spec 11.4、11.5、`src/infrastructure/persistence/schema.ts`のmemories、`src/domain/contracts.ts:180-196` Memory | 実装（Memory versionまたはevent orderingを追加）／下流（競合時の扱いを要件化） |
| 8 | MEDIUM | D / 過剰 | 予測・誤差の永続化が`prediction_records`、`prediction_evaluations`、`g3_tasks`、`memory_mutations`に分かれるが、既存の`agent_runs.result`、`events`、`state_changes`、`autonomous_schedules`と監査情報が重複する。 | 新spec 13章、`src/infrastructure/persistence/schema.ts`のagentRuns/events/stateChanges/autonomousSchedules | 実装（既存Run/Eventへ寄せる）／下流（新tableが必要な理由をADR化） |
| 9 | MEDIUM | F | memory-update EventはLLMを呼ばないため、targetCandidateIndexが古い場合に「再検索するかno-opにするか」を誰が決めるかが曖昧。再検索で候補が変わった場合の意味判断を通常コードだけで行うのは難しい。 | 新spec 5.4、11.4、14章 | 下流（再検索・no-opの決定規則を定義）／実装（候補のversion照合） |
| 10 | MEDIUM | A / D | user-message > memory-update > G3 > reflectionの優先順位は、既存のAgentRuntimeがAgent単位で全Eventを直列化する構造と衝突する。実行中のmemory-update/reflectionを中断しない限り、user-messageは待たされる。 | 新spec 5.4、14章、`src/application/agent-runtime.ts`の`#serialize` | 実装（優先度付きqueue、中断、別lane）／下流（遅延許容を要件化） |
| 11 | MEDIUM | E | actionEffectsは`previousAction`、`actionExpectation`、`effect`を持つが、どの予測候補に対するeffectかが自然言語だけでは曖昧。複数候補がある場合、effectの帰属がずれる。 | 新spec 7.3、15章 | 下流（effectの対象を候補と対応づける）／実装（evaluations内にeffectを持たせる） |
| 12 | MEDIUM | E | `actionExpectation`、`memoryUpdates`、`evaluations`、`actionEffects`、`predictionContext`の追加で、AgentCoreの入力・出力Schemaとpromptが増える。既存NFR-4の4,500 / 8,000 tokenとtestへの影響が未評価。 | 新spec 7.3、12章、`docs/D2/REQUIREMENTS.md:140` NFR-4、`src/infrastructure/agent/deep-agent-harness.ts` | 下流（SchemaとContextの予算を再評価）／実装（test fixture更新） |
| 13 | MEDIUM | E / 過剰 | 新specがEvent payload、table名、tool引数まで定義しており、ARCHITECTUREの責務と重複する。一次ドキュメントが実装詳細に寄りすぎ、変更時にdocsと二重管理になる。 | 新spec 11.4、13章、`docs/D2/ARCHITECTURE.md` | 上流（概念・不変条件に絞る）／下流（payloadとtableはARCHITECTUREへ移す） |
| 14 | LOW | D / 残存処理 | 既存の`memory_search`はILIKE、`user_context_get`と`relationship_search`は個別SQLで、共通RetrievalServiceのadapterにする方針だが、旧SQL・旧ランキングを削除する作業が明記されていない。testのTool一覧も固定。 | `src/infrastructure/tools/agent-context-tools.ts:72,109,122`、`tests/integration/persistence.test.ts:290`、新spec 10.2 | 実装（旧SQLをadapterへ置換し、testを更新） |
| 15 | LOW | F | 背景経験100件/体の生成・検証・レビューは大きな作業だが、感情・動機・行動への効果を測る評価が「背景経験あり/なし」に留まる。どの経験がどの appraisal を変えたかの分析が弱い。 | 新spec 9.6、15.2 | 下流（背景経験の効果測定を追加） |

## 目的との整合性

### 噛み合っている点

- 予測誤差をappraisalへ入れ、Meaning / Feeling、Desire、Actionへつなげる循環は、一個体の認知として目的に合う。
- 誤差低減のDesireが、確認、検索、信念維持、拒否、距離取りを含むため、迎合に固定されていない。
- Memoryのcreate / update / no-opと、誤った更新の許容が、人間らしい記憶の不完全さに合う。
- RAGのqueryを予測・観測・contextSummaryの自然言語にすることで、意味タグの恣意性を避けている。
- MemoryUpdate EventとReflection Eventの共通化は、更新経路の重複を減らす方向として正しい。

### 弱い点

- 予測誤差の評価（G1/G2）と、AgentのMeaning / Feeling（EventAssessment）が別物として並んでいる。予測誤差がFeelingへどう変換されるかが、prompt任せになっている。
- `actionExpectation`と`actionEffects`が、既存の`desire`と`RecentExperience`のAction結果と重複する。新しいフィードバックloopが既存のDesire/Actionの評価と二重になる。
- MemoryUpdate EventとReflection Eventの分離で、Reflectionの原子的な長期更新が崩れる。
- 監査用のtableが増え、既存のRun/Event/StateChangeと重複する。
- Eventの優先順位が、既存の直列化されたAgentRuntimeと衝突する。

## 共通化できるロジック

| 重複 | 統合案 |
|---|---|
| Memory書込み（AgentRuntime、Reflection、EventTransaction） | MemoryWriteServiceへ一本化し、既存の3経路を削除する |
| Memory検索（PostgresMemoryRetriever、memory_search、user_context_get、relationship_search） | 共通RetrievalServiceへ寄せ、既存Toolはadapterにする。ILIKEの旧rankingを削除する |
| 予測・誤差の保存 | `agent_runs.result`と`events`へ寄せる。専用tableは集計要件が明確な場合だけ追加する |
| G3 Taskの状態管理 | `autonomous_schedules`と`agent_runs`のlease/retryを再利用する。`g3_tasks`を追加するなら理由をADR化する |
| Memory mutationの監査 | `state_changes`またはEvent logへ寄せる。`memory_mutations`を追加するならbefore/afterが必要な理由を明記する |
| Actionの結果評価 | `RecentExperience`のAction結果・progressChangedを拡張し、`actionEffects`を別概念にしない |
| Actionの期待 | 既存の`desire`または`meaning`の一部として表し、`actionExpectation`を独立fieldにしない |
| 予測評価とAssessment | G1/G2の`evaluations`をAssessmentの入力にし、Feelingを二重に作らない |
| Event処理 | Scheduler/AgentRuntimeのinternal Event handlerを共通化し、memory-update専用の第二runtimeを作らない |

## 古い処理を残さないための確認

- AgentRuntimeの`remember`から直接INSERTしている経路をMemoryWriteServiceへ移す。
- EventTransactionの`INSERT INTO memories`をMemoryWriteService経由にする。
- Reflectionの`INSERT INTO memories`をMemoryWriteService経由にする。
- `memory_search`のILIKE SQLと、`user_context_get`/`relationship_search`の個別rankingを共通Retrievalのadapterへ置き換える。
- `PostgresMemoryRetriever`が本番で未使用のままなら、配線するか削除する。
- `AgentStatePatchResult.remember`と`memoryUpdates`の二重経路を解消する。
- `AgentCoreOutput`の`actionExpectation`/`memoryUpdates`追加時に、既存のflat schemaとrepair messageを更新する。
- exact tool list、AgentCoreInput strict test、prompt長、Context 4,500 token testを更新する。
- Reflectionの直接Memory INSERTを残したまま、memory-update Eventを追加しない。

## 推奨する整理

1. **transaction境界を先に決める**
   user-message Event内のAction・State・Memory・Outboxは既存NFR-8の一括transactionを維持する。G1/G2/G3の応答後Memory更新だけをmemory-update Eventへ分ける。MainAgentの`remember`は応答transactionに残す。

2. **Reflectionの原子性を守る**
   ReflectionのMemory更新とSelf / Relationship / Concern更新を同じtransactionにするか、二段階にするなら補償処理を定義する。Memoryだけ先に確定する設計は避ける。

3. **入出力を既存fieldへ寄せる**
   `actionExpectation`は`desire`へ、`actionEffects`は`RecentExperience`のAction結果へ、`memoryUpdates`は`remember`/Patchの共通Mutationへ寄せる。新fieldを増やす前に、既存fieldで表現できないか確認する。

4. **Event処理を共通化する**
   memory-update Eventは専用runtimeを作らず、Scheduler/AgentRuntimeのinternal Event handlerとして実装する。優先度・中断・lease・retryを既存の仕組みと共有する。

5. **保存先を既存の監査基盤へ寄せる**
   prediction_records / prediction_evaluations / g3_tasks / memory_mutationsは、agent_runs / events / state_changes / autonomous_schedulesで代替できないか検討する。追加する場合はADRで理由を残す。

6. **古いMemory書込み・検索を削除する**
   MemoryWriteServiceと共通RetrievalServiceを追加するだけでなく、既存の直接INSERTと個別SQL rankingを削除する。残すと二重経路になる。

## Issue化を推奨する指摘

- #1：ReflectionのMemory更新とSelf / Relationship / Concern更新のtransaction境界を決める。
- #2：MainAgentのMemory更新をuser-message transactionに残すか、memory-update Eventへ移すか決める。
- #3：memory-update Eventの実行主体と、user-message優先の中断・並行制御を決める。
- #4：既存のMemory書込み3経路をMemoryWriteServiceへ移行し、旧INSERTを削除する。
- #5：`remember` / `memoryUpdates`、`desire` / `actionExpectation`、`RecentExperience` / `actionEffects`の重複を解消する。
- #6：Prediction EvaluationとEventAssessment / Feelingの関係を定義する。
- #7：Memory updateのversion・競合解決を定義する。
- #8：prediction / g3 / memory mutationの永続化を既存Run/Event/StateChangeへ寄せられるか検討する。
- #9：memory-update Eventのstale candidate時の再検索・no-opの決定規則を定義する。
- #10：Event優先度と既存AgentRuntimeの直列化の整合を取る。

## 機械検査の結果

```text
# ID トレース検査結果

| 接頭辞 | 定義数 |
|---|---|
| C | 61 |
| OV | 0 |
| FR | 47 |
| NFR | 13 |
| AC | 10 |
| UI | 0 |
| ADR | 11 |
| W | 0 |

ERROR 0 件 / WARN 32 件 / INFO 4 件
```

WARN 32件は、新しいC-30〜C-61がまだ`docs/D2/REQUIREMENTS.md`などから参照されていないため。docs更新後に解消する想定。
