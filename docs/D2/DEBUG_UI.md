# Debug UI 設計

## 1. 目的

Debug UI は、Agent の Event 処理を**読み取り専用**で観測するための運用 UI である。

目的:

- どの Event が、どの入力で、どのように処理されたかを追う
- Agent Core の判断と、その結果としての State / Concern / Memory の変化を分けて確認する
- commit 後の配送・Experience Integration・予測・派生 Event を確認する
- Conversation の status、root、counter、再開判断を確認する
- 不具合時に、どの処理段階で何が起きたかを特定する

非目的:

- Agent の状態を更新する
- Agent Core を再実行する
- モデルの内部思考や prompt 全文を表示する
- 過去の Event を再構成・backfill する
- 本番の制御・承認・手動介入を行う

## 2. 基本原則

- 読み取り専用。GET 以外は 405。
- Debug UI は `Pool` / `PoolClient` を直接受け取らない。
- データ取得は `DebugUiRepository` の read-only query に限定する。
- browser へ返す値は HTML escape する。
- `Cache-Control: no-store`。
- secret、prompt 全文、内部思考、Tool の生入出力全文は表示しない。
- 表示できない情報は「なし」「保存断面なし」と明示する。

## 3. 構成

```text
Browser
  │ GET only
  ▼
Debug UI HTTP server
  │
  ▼
DebugUiRepository
  │ read-only SELECT
  ▼
PostgreSQL (app schema)
```

### 3.1 HTTP API

| Method | Path | 内容 |
|---|---|---|
| GET | `/` | Agent選択のHTML |
| GET | `/agents/**` | 共通shellのHTML |
| GET | `/api/agents` | Agent 一覧 |
| GET | `/api/agents/:agentId` | Agent overview |
| GET | `/api/agents/:agentId/metrics` | SQL 集計指標 |
| GET | `/api/agents/:agentId/events` | Event 一覧 |
| GET | `/api/agents/:agentId/events/:eventId` | Event 詳細 |
| GET | `/api/agents/:agentId/runs` | Run 一覧 |
| GET | `/api/agents/:agentId/runs/:runId` | Run 詳細 |
| GET | `/api/agents/:agentId/memories` | Memory 一覧 |
| GET | `/api/agents/:agentId/predictions` | Prediction |
| GET | `/api/agents/:agentId/memory-updates` | Memory mutation |
| GET | `/api/agents/:agentId/trace-gaps` | Event trace 外の更新 |
| GET | `/api/agents/:agentId/background-experiences` | Background Experience |
| GET | `/api/agents/:agentId/g3` | G3 task |

- `limit`は省略または不正値なら50。Eventは最大500件、その他は最大100件を返す。
- `days`は省略または不正値なら30。1〜365に丸める。
- 未知のAgentのoverview・metrics、未知のEvent・Run詳細は404。一覧APIは未知のAgentでも空配列を返す。
- query例外は500とJSON error。
- 現在のUIが直接呼ぶAPIは`/api/agents`、`/api/agents/:agentId`、`events?limit=500`、`events/:eventId`、`metrics?days=`だけである。
- `runs`、`memories`、`background-experiences`、`trace-gaps`の専用APIは画面から呼ばれていない。
- `predictions`、`memory-updates`、`g3`の専用APIも画面からは呼ばれていない。ただし、Event詳細はEvent traceに含まれるprediction / predictionEvaluation / G3 task / memoryMutationを表示する。

### 3.2 データ所有

Debug UI は対象 Agent のデータだけを表示する。
Agent 所有の Event、Run、State、Memory、Conversation を、`agent_id` 条件付きで取得する。

## 4. 共通シェル

### 4.1 ページとルーティング

| Path | 画面 |
|---|---|
| `/` | Agent 選択 |
| `/agents/:agentId` | Event Timeline |
| `/agents/:agentId/timeline` | Event Timeline |
| `/agents/:agentId/events/:eventId` | Event 詳細 |
| `/agents/:agentId/conversations` | Conversations |
| `/agents/:agentId/state` | State |
| `/agents/:agentId/metrics` | Metrics |

- `/agents/:agentId`はtimelineとして扱う。
- History APIを使い、back / forwardとreloadで同じ画面へ戻る。
- Event詳細はTimelineの行から開く。
- すべての画面は同じHTML shellを使う。

### 4.2 ヘッダー

- Agent選択: `/api/agents`のAgent IDを選択肢に表示する。変更するとtimelineへ移動する。
- ナビゲーション: Agent選択後にTimeline / Conversations / State / Metricsを表示する。
- 更新: 画面の取得データを読み直す。
- status: 読み込み失敗時に「失敗: ...」を表示する。最終更新時刻は表示しない。

### 4.3 共通の表示形式

- 画面はパネルの集合で構成する。
- パネルは見出し、要約、必要な場合だけ「詳細を表示」を持つ。
- 「詳細を表示」には、そのパネルへ渡されたデータのraw JSONを表示する。
- 値がない場合は`—`、項目がない場合は「なし」と表示する。
- 時刻はAsia/Tokyoの`YYYY/MM/DD HH:mm:ss JST`で表示する。
- 欠損値やHTMLをそのまま埋め込まず、HTML escapeする。
- 画面の初期表示は「読み込み中…」、失敗時はErrorパネルとstatusのエラー文で示す。

## 5. ページとパネル

### 5.1 Agent 選択（`/`）

パネル「Agent を選択」を表示する。説明文だけを表示し、Agentの集計やStateは表示しない。

ヘッダーのAgent選択からAgentを選ぶと、選んだAgentのtimelineへ移動する。

### 5.2 Event Timeline（`/agents/:agentId`、`/agents/:agentId/timeline`）

ページ上部に処理フローを5段階で表示する。

1. Event: 受信・観測
2. Gate / Conversation: 扱い・会話目的
3. Desire Selector: 入力・Desire・Policy
4. Agent Core: Tool・Action・Emotions
5. Core後処理: Lifecycle・Integration・配送

パネル「Event Timeline」を表示する。Eventは最大500件を取得し、フィルタは取得済み集合に適用する。

#### フィルタ

| 対象 | 内容 |
|---|---|
| Kind | `all`と、Eventごとの`kind / internal targetKind`の組 |
| Status | `all`と、後述の表示status |
| 件数 | フィルタ後の件数 / 全件数 |

#### 一覧の列

| 列 | 表示 |
|---|---|
| 発生 | Eventの`occurredAt` |
| Event | Event kind。internal targetKindがあれば`kind / target` |
| 話者 | message-receivedとlegacy user-messageだけに表示する。`observation.content.peerName`、なければ`observation.actor.id`、なければ`—` |
| 処理担当 | そのEventを所有・処理する`agentId` |
| Source | `event.source` |
| 概要 | `observation.summary`。なければ`observation.content.reason`。なければ「要約なし」 |
| Desire / Action | Runの結果のDesire（focus / intention）とAction（type。respondならcontent先頭80文字） |
| Conversation | Conversation status。`active`または`inactive`のbadge。対象外は`—` |
| 状態 | 後述の表示status |

- 行クリックでそのEventの詳細へ移動する。
- 一覧のページングはなく、直近500件より前は表示しない。
- kindとstatusのフィルタはクライアント側で行う。

### 5.3 Event 詳細（`/agents/:agentId/events/:eventId`）

`GET /api/agents/:agentId/events/:eventId`のtraceと、timelineのEvent一覧を使う。

#### ヘッダー

- Breadcrumb: Timeline / Eventの発生時刻
- 見出し: Event kindとinternal targetKind
- At a glance: 話者、処理担当、Desire、DesirePolicy、Action、Focused concerns件数、Concern lifecycle件数、Post failures件数
  - Actionはtypeだけを表示する
  - Desireは`focus / intention`、ない場合は「なし」
  - Post failuresはExperience IntegrationのrunのうちfailureReasonがある件数
- Eventの概要とID
- timeline上で隣のEventへの移動リンク
- 1から5のステップへの移動

At a glanceの話者と処理担当は、Event発話者とEvent処理担当を混同しないように別項目にする。

#### Step 1: Event 発生

- **Eventの役割・Concern経路**
  - Event、目的、理由、対象
  - 目的は`internalKind`または`observation.content.targetKind`の値で決める
  - 理由は`observation.content.reason`、なければ概要
  - 対象は`observation.content.targetId`、なければ`—`
- **発火した Event**
  - Kind、発生時刻、Source、状態、概要

#### Step 2: Gate

- **受信 / Observation Gate**
  - 判断badge、理由、model calls、retrieval count
  - ない場合は「Observation Gate なし」
- **Idle Conversation Gate**
  - 判断badge、peer、理由、model calls
  - ない場合は「Idle Gate なし」

#### Step 3: Desire Selector

`internal` Eventの`targetKind`が`concern-formation`または`concern-due`の場合は、通常の入力・出力パネルの代わりに「Runtime専用分岐」を表示する。

Runtime専用分岐:

- Event branch
- このステップの層: 実行なし
- 理由: Agent Coreを通らずRuntimeが専用処理を実行する
- 合成Actionのtype

通常のEventでは次のパネルを表示する。

- **Desire Selector 入力**
  - Eventの概要
  - currentConcern（activeなConcernのfocusとmotiveKinds）
  - histories（件数と直近6件のrole / content / 時刻）
  - attentionCandidates（kind、label、score、reason）
  - personKnowingProfile（basic / breadth / depth / model）
  - character、values、communicationStyle、boundaries
  - relationships（description）
  - emotionEpisodes件数
  - 詳細は`snapshot.selectorInput`、なければsnapshotそのもの
- **Desire Selector 出力**
  - focus、intention、desirePolicy
  - 詳細はDesireオブジェクト
- **Agent Core 入力**
  - desire、desirePolicy、Eventの概要、histories件数
  - 詳細は`snapshot.agentCoreInput`、なければsnapshotそのもの

保存断面がない場合は、Desire Selector / Agent Core入力のパネルを1つにまとめる。Desire Selector 出力パネルは引き続き表示する。入力パネルには次を表示する。

- Runがない: 「このEventには Agent Run がありません。」
- 旧RunでinputSnapshotがない: 「この履歴は入力スナップショット導入前です。」
- その他: 「保存断面なし」

#### Step 4: Agent Core

Step3と同じく、Runtime専用分岐のEventでは「Runtime専用分岐」を表示する。通常のEventでは次のパネルを表示する。

- **Tool 実行**
  - Tool名、成功/失敗、Errorの一覧
  - Tool実行がない場合は「Tool 実行なし」
- **Agent Core 出力**
  - Selected Concern
  - Emotions（emotionと強度）
  - Emotion resolutions（解消したemotion）
  - Action（respondはtype / content / recipient、no-external-actionはtype / reason）
  - failureReason（ある場合）
- **Commit（内部処理）**
  - Event status
  - Run ID
  - 作成したOutbox件数
  - focused Concern件数

#### Step 5: Core後処理

- **Experience Integration**
  - 各runのstatus
  - Memory mutationのoperation別件数
  - 詳細はexperienceIntegrationsとmemoryMutations
- **ConcernLifecycle結果**
  - keepReviewCount
  - Concern activity（kind、direction、focusまたはconcernId、reason）
  - 詳細はすべてのconcernActivities
- **配送**
  - Outboxごとのstatus、attempt、destination
- **派生 Event**
  - 派生Eventのkind、summary、status
- **予測 / G3**
  - predictions件数、predictionEvaluations件数、G3 task件数
  - G3 taskのphase、status、findings / hypotheses件数、failureReason
  - 詳細はpredictions、predictionEvaluations、g3Tasks
- **Scheduled Task**
  - instruction、status、executeAt
  - 詳細はscheduledTasks

### 5.4 Conversations（`/agents/:agentId/conversations`）

`GET /api/agents/:agentId`のoverviewだけを使う。Conversationsの総数などは、overviewが返す最大100件のConversationを対象にする。

#### Conversations

- 総数
- active Conversation（bot-bot）
- active user-bot
- active other
- inactive
- 詳細はconversations

#### Conversation Tree

- `message_relations`の返信edgeをたどり、メッセージ単位のnodeでツリーを作る
- 同じexternal messageはAgentごとに複数nodeにせず、メッセージのnodeへ処理記録を集約する
- 1ページ10スレッド。前ページ、次ページ、ページ番号、thread総数を表示する
- 1 nodeに、speakerIdまたはprocessingAgent、createdAt、Conversation status、Conversation root badge、親不明root badge、本文を表示する
- 本文がない場合は「（本文なし）」
- conversation rootと返信ツリーのrootを区別する
- 各処理記録について、処理AgentのEvent詳細とrun IDへの導線を表示する
- 親が保存前・取得範囲外・削除済みのmessageは親不明rootとする

#### Idle Conversation Gate

最新5件を、時刻、判断、peer、理由の表で表示する。

### 5.5 State（`/agents/:agentId/state`）

`GET /api/agents/:agentId`のoverviewを使う。

- **Self / State**
  - character、values、communicationStyle、boundaries
  - state version、updated
- **active Concern**
  - activeなConcernのfocus、status、そのConcernのreviewed keep件数
- **Emotion**
  - emotion、status、intensity、target（targetKind: targetLabel）、causeLabel、sourceKinds、origin、updatedAt
- **Relationship**
  - subjectId、description
- **Reflection**
  - 最新10件の作成時刻、status、failureReason。詳細は全Reflection
- **Reflector attempts**
  - 件数。詳細は全attempt
- **Memory batch**
  - 件数。詳細は全batch
- **Evidence resolution**
  - 件数。詳細は全resolution
- **PersonBasicKnowledge**
  - subjectごとに10 fieldを表示する。rowがないfieldはunknownとして示す
  - subjectごとに`stable`とknown件数を表示する
  - field、status、value、gap baseを表示する
  - stableはcallNameがknown、かつoccupationまたはlocationがknown
  - gap baseは表示専用の目安で、Attentionの実計算値ではない
- **PersonKnowingProfile**
  - subject、basic、breadth、depth、model
  - personCoverage、personDeficit、nameDeficit、basicDeficit
  - clusterCount、topicCount
  - displayStage
  - displayStageは`basic` / `getting-to-know` / `established`を表示する。basicCoverageが0.4未満ならbasic、personCoverageが0.5未満ならgetting-to-know、それ以外はestablished。判定には使わない

`basicRamp`は表示しない。bot別のAttentionWeightsをDebug UIが取得できないため、表示値がruntimeの計算とずれるのを避ける。

### 5.6 Metrics（`/agents/:agentId/metrics`）

期間は7日 / 30日 / 90日を切り替えられる。生成時刻を表示する。値は読み取り専用のSQL集計で、LLM評価はまだ行わない。

- **Concern**
  - active、total、切替、作成/派生、終了
  - 寿命の中央値・平均、focus長の平均
  - 終了理由、motiveKinds
- **Conversation**
  - 総数、active、inactive
  - user-main (active/total)、peer (active/total)、other
  - 平均メッセージ数、平均turn数、平均時間（分）
  - 重複active thread、no-external-action
- **Self / Reflection**
  - Reflection実行・completed・failed
  - SelfChange件数、SelfChange対象、stateChanges
- **Memory / Relationship**
  - Memory総数、期間内件数、Memory kind、perspective
  - Relationship subjects、Relationship changes
- **自律性 / Event**
  - idle、idle respond、idle応答率
  - Observation Gate engage / ignore、engage → respond、engage → no-external-action
  - Event kind、internal target、Observation Gate、Scheduled Task

感情Episodeの集計はMetricsに含めない。現在の感情はStateのEmotionパネルで確認する。

## 6. 表示規則

### 6.1 Summary と詳細

- パネルの要約は日本語の項目名と表で表示する。
- raw JSONは「詳細を表示」に置く。
- statusとfailureはbadgeまたは色で示す。
- 存在しないデータを推測しない。「なし」「該当なし」「保存断面なし」と明示する。

### 6.2 Eventの表示statusと話者

`statusOf`の判定順は次のとおり。

1. failureReasonがある: 失敗
2. Event statusがignored: 無視
3. finishedAtがある、またはstatusがcompleted: 完了
4. statusがprocessing: 処理中
5. それ以外: statusの値。なければRunなし

話者は、message-receivedとlegacy user-messageだけに表示する。`observation.content.peerName`を優先し、なければ`observation.actor.id`を表示する。非メッセージEventは`—`とする。

処理担当は、発話者とは別にEventの`agentId`を表示する。

### 6.3 Agent Coreの判断

Agent Core出力は、Runのresult.assessmentとresult.outputから表示する。

- Selected Concern: focused activityのConcern。なければsnapshotのactive Concern
- Emotions: Eventで生じた、または再評価した対象付き感情
- Emotion resolutions: 今回解消した感情
- Desire: focusとintention
- Action: type、content、recipient、reason
- failureReason

入力snapshot、Tool一覧、stateChangesを同じパネルへ混ぜない。

### 6.4 CommitとCore後処理

Commitパネルは、そのEventの同期commit結果だけを表示する。

- Event status、Run ID、Outbox作成数、focused Concern件数

次の処理はCore後処理としてStep5の各パネルに分ける。

- Experience Integration
- ConcernLifecycleのresult（deactivated / created / derived / reviewed）
- 配送
- 派生Event
- 予測 / G3
- Scheduled Task

Concern activityは「選ばれたConcernの一覧」ではない。`focused`はそのRunで中心にしたConcern、`deactivated / created / derived / reviewed`はConcernLifecycleの結果を表す。

### 6.5 Conversation

- ConversationはAgent所有のstatus、root、counter、cooldownを保持する。Goalやmodeは持たない。
- 返信ツリーのedgeは`message_relations`を使う。
- 同じ外部メッセージをAgentごとに複数nodeとして表示せず、Conversation statusとEvent traceをnodeへ集約する。
- 送受信方向の表示は持たず、senderを表示する。
- inactive Conversationのmessageも履歴として表示する。
- active Conversation数はbot-botだけで数える。user-botは参考に別表示する。
- Conversation Treeは最新500メッセージの背後から返信relationをたどった最大500 nodeを対象にする。取得範囲外は親不明rootになる。

## 7. 制約と既知の制限

- old Run は `inputSnapshot` がない場合がある。
- Event 詳細は Event 選択後に生成される。
- 過去の Event を backfill しない。
- Debug UI は本番の状態を変更しないため、表示と現在 State がずれる場合がある。
- raw ID は監査用に表示するが、summary では focus など人間が読める値を優先する。
- prompt 全文、モデルの内部思考、secret は表示しない。

### 現行実装との差分

次の項目は、この設計と現在の画面実装が一致していない。実装を修正するまでは、画面の現在の表示を優先する。

- Event Timelineの表は`Conversation`列の見出しがあるが、行のセルが出力されていない。Conversation statusを表示する設計だが、現在は表示されない。
- Event詳細のパネル見出し番号がステップ番号と一致していない。Step2は`2-1`、`2-3`で`2-2`がない。Step3は`2-4`、`2-5`、`2-5`で番号が重複する。Step4は`3-1`〜`3-3`、Step5は`4-1`〜`4-6`になっている。
- Event詳細の`Selected Concern`は`eventDecisionView`で計算されるが、Agent Core出力パネルに表示されていない。
- Event traceの`stateChanges`は取得できるが、専用パネルがない。
- `/api/agents/:agentId/trace-gaps`はAPIとしてあるが、画面から呼ばれていない。Event台帳に起点のない更新を通常traceと区別して表示するNFR-12の画面表示は未実装である。
- Tool実行の「詳細を表示」は、現在`tool_executions`の`input`と`result`も含む。これは「Toolの生入出力全文は表示しない」という§2の原則と一致していない。
- StateのReflection / Reflector attemptsの「詳細を表示」は、Reflection runの`input`・`output`と`reflection_tool_executions`の`input`・`result`も含む。Toolの生入出力を表示しない原則と一致していない。

## 8. テスト方針

- `tests/unit/debug-ui.test.ts`
  - ページの現在の見出し
  - query が SELECT のみ
  - Agent ownership filter
  - HTML escape
  - Event の decision / commit / post-process
  - Conversation Tree / Idle Gate / 親不明root
  - HTML shellがページ名、ナビゲーション、ルーター関数、主要ヘルパーを含むことの確認
  - summary helper の定義
  - クライアント側の全route実行とAgent選択画面の操作は未test
- `tests/unit/debug-ui-person-knowing-profile.test.ts` / `tests/integration/debug-ui-repository.test.ts`
  - PersonKnowingProfileの表示とrepositoryの読取り契約
- `tests/unit/conversation-tree.test.ts` / `tests/integration/conversation-tree.test.ts` / `tests/integration/conversation-normal-message.test.ts`
  - Conversation TreeのCT-1〜CT-11
  - message_relations / conversation_messages / message_processingのjoin
  - Conversation rootと返信ツリーrootの区別
- page script の構文チェック
- `tsc` / `eslint`

## 9. 関連

- NFR-12
- AC-27
- ADR-9
- [Issue 145](../../issues/145-debug-ui-event-decision-changes-following.md)
- [Issue 146](../../issues/146-debug-ui-event-flow-alignment.md)
- [Issue 147](../../issues/147-debug-ui-redesign.md)
- [Issue 148](../../issues/148-debug-ui-commit-vs-post-process.md)
- [Issue 149](../../issues/149-debug-ui-merge-commit-step.md)
- [Issue 150](../../issues/150-debug-ui-human-readable-summaries.md)
- [Issue 151](../../issues/151-debug-ui-summary-helpers.md)
- [Issue 152](../../issues/152-debug-ui-event-purpose-helper.md)
- [Issue 427](../../issues/427-debug-ui-page-panel-design.md)
- [Issue 428](../../issues/428-d1-conversation-goal-model-cleanup.md)
