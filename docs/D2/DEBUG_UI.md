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
| GET | `/` | Debug UI HTML |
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

- `limit` query は正の整数だけを受け付ける。
- 未知の Agent / Event / Run は 404。
- query 例外は 500 と JSON error。

### 3.2 データ所有

Debug UI は対象 Agent のデータだけを表示する。
Agent 所有の Event、Run、State、Memory、Conversation を、`agent_id` 条件付きで取得する。

## 4. 画面構成

### 4.0 ページとルーティング

```text
/                          Agent 選択
/agents/:id/timeline       Event タイムライン
/agents/:id/events/:eventId Event 詳細
/agents/:id/conversations  Conversation 一覧・Tree・Idle Gate
/agents/:id/state          Self / State / Reflection
/agents/:id/metrics        コンセプト観測用のSQL集計
```

History API を使い、back / reload でも同じページへ戻る。
`/agents/:id` は timeline として扱う。

ヘッダー:

- Agent 選択
- Timeline / Conversations / State の nav
- 更新
- 最終更新 / error

### 4.1 Timeline

- kind / status filter（無視を含む）
- Event 一覧（直近500件）
  - 発生時刻
  - Event kind
  - 話者（message-received と legacy user-message だけに表示。peerName を優先し、未解決時は observation.actor.id へ退避する。非メッセージEventは「—」）
  - 処理担当（そのEventを所有・処理するAgent ID。話者とは別に表示する）
  - source
  - 概要
  - Desire / Action
  - 状態
- 行クリックで Event 詳細へ
- 上部に4段階の処理フローを表示
  1. Event 発生
  2. Agent Core 前処理
  3. Agent Core（Tool・評価・Action・Commit）
  4. Core後処理

### 4.2 Event 詳細

4ステップで表示する。

#### 1. Event 発生

- 1-1. Event の役割・Concern 経路
- 1-2. 発火した Event

#### 2. Agent Core 前処理

- 2-1. 受信 / Observation Gate
- 2-3. Idle Conversation Gate
- 2-4. 判断入力（Run 開始時の保存断面）

#### 3. Agent Core

- 3-1. Tool 実行
- 3-2. 評価・Desire・Action
  - Selected Concern
  - Feeling
  - Desire
  - Action
- 3-3. Commit（内部処理）
  - status
  - Run ID
  - Outbox 作成数
  - Mood / focused Concern の即時結果

#### 4. Core後処理

- 4-1. ConcernLifecycle
- 4-2. Experience Integration
- 4-3. 配送
- 4-4. 派生 Event
- 4-5. 予測 / G3
- 4-6. Scheduled Task

Event header に At a glance と前後 Event 移動を置く。At a glance には話者（peerName優先、未解決時は監査actor ID、非メッセージEventは「—」）と処理担当Agentを、Event発話者とEvent処理担当の混同を避けるために別項目で表示する。

### 4.3 Conversations

- Conversation Tree
  - メッセージ単位のnodeと`message_relations`のreply親子
  - Conversation rootと返信ツリーrootの区別
  - 親不明 root
  - message から Event 詳細へ
  - 10スレッドごとのページング
- active Conversation数
  - bot-botのみを数える
  - user-botは参考表示として分け、active Conversation数に含めない
- Idle Conversation Gate の判断履歴

### 4.4 Metrics

読み取り専用のSQL集計だけを表示する。LLM評価はまだ行わない。

- Concern
  - active / total
  - 切替回数
  - 作成・派生数（created + derived）
  - 終了数
  - 寿命の中央値・平均
  - 終了理由
  - motiveKinds
  - focus長
- Mood
  - 現在のMood
  - Mood変化回数
  - Feelingの回数・平均強度
- Conversation
  - active / inactive
  - active Conversation数（bot-botのみ）
  - user-main（active / total）
  - peer（active / total）
  - other
  - 平均メッセージ数・turn数・時間
  - 重複active thread
  - no-external-action
- Self / Reflection
  - Reflection実行・成功・失敗
  - SelfChange数・対象
  - Relationship更新はSelfChange recordから集計
  - state_changes
- Memory / Relationship
  - Memory総数・期間内件数
  - kind / perspective
  - Relationship subjects・更新数
- 自律性 / Event
  - Event kind / internal target
  - idle数・idle応答率
  - Observation Gate
    - engage / ignore
    - engage → respond
    - engage → no-external-action
  - Scheduled Task

期間は7 / 30 / 90日を切り替えられる。
ツール失敗率と品質・安全指標は表示しない。

### 4.5 State

- Self / Mood
  - character / values / communicationStyle / boundaries（selfのperson_models）
  - commitments（agent_states）
  - Mood
- active Concern
- Relationship（otherのperson_modelsから生成したsubjectと説明）
- Reflection
- Reflector attempts
- Memory batch
- Evidence resolution
- PersonBasicKnowledge
- PersonKnowingProfile
  - basicCoverage / topicBreadth / topicDepth / personModelCoverage
  - personCoverage / personDeficit / nameDeficit / basicDeficit
  - clusterCount / topicCount
  - displayStage（表示専用。Attention / Desire / Concernの判定には使わない）
- basicRampは表示しない。bot別のAttentionWeightsをDebug UIが取得できないため、表示値がruntimeの計算とずれるのを避ける。

## 5. 表示規則

### 5.1 Summary と詳細

- summary は日本語ラベルと表で表示する
- raw JSON は各カードの「詳細を表示」にだけ置く
- status / failure は badge / color で表示する

### 5.2 Agent Core の判断

`3-2. 評価・Desire・Action` は Agent Core の出力だけを表示する。

- Selected Concern
  - `focused` activity の Concern
  - focus / ID / status
- Feeling
- Desire
- Action
- failureReason

`state_changes` の target / operation、budget、Tool 一覧はここに混ぜない。

### 5.3 Commit と Core後処理

Step3 の `3-3. Commit` は同期 commit の結果だけを表示する。

- event status
- Run ID
- Outbox 作成数
- Mood / focused Concern の即時結果

commit 後の処理は Step4 に表示する。

- `focused` は同期 commit
- `deactivated` / `created` / `derived` / `reviewed` は ConcernLifecycle
- 配送・派生Event・予測/G3・Scheduled Task は個別のサブカード

Concern の deactivate / create は ConcernLifecycle が実行する。
Experience Integration は通常 Event 後に `ConcernLifecycle.deactivate` の review を1回呼び、closed なら create する。
`concern-due` も同じ ConcernLifecycle を通る。

### 5.4 Concern activity

`concernActivities` は「選ばれた Concern の一覧」ではない。


- `focused`: その Run で中心にした Concern
- `deactivated` / `created`: ConcernLifecycle の結果

## 6. Conversation 表示

- Conversation は Agent 所有の status / root / counter / cooldown を表示する。Goalやmodeは持たない。
- Conversation Tree はメッセージ単位のnodeと`message_relations`のreply親子を表示する。
- 同じ外部メッセージをAgentごとに複数nodeとして表示せず、Conversation statusとEvent traceをnodeのrecordへ集約する。
- 親が保存前・取得範囲外・削除済みの message は「親不明root」とする。
- Conversation rootと返信ツリー全体のrootを区別する。
- 送受信方向の表示は持たず、senderを表示する。
- inactive Conversationのメッセージも履歴として表示できる。
- すべてのメッセージrootと返信relationを表示する。
- active Conversation数はbot-botのみを数え、user-botは含めない。
- Idle Conversation Gate の `ignore | initiate | resume` を表示する。

## 7. 制約と既知の制限

- old Run は `inputSnapshot` がない場合がある。
- Event 詳細は Event 選択後に生成される。
- 過去の Event を backfill しない。
- Debug UI は本番の状態を変更しないため、表示と現在 State がずれる場合がある。
- raw ID は監査用に表示するが、summary では focus など人間が読める値を優先する。
- prompt 全文、モデルの内部思考、secret は表示しない。

## 8. テスト方針

- `tests/unit/debug-ui.test.ts`
  - query が SELECT のみ
  - Agent ownership filter
  - HTML escape
  - Event の decision / commit / post-process
  - Conversation Tree / Idle Gate / 親不明root
  - 4ページ shell と routing
  - summary helper の定義
- `tests/unit/conversation-tree.test.ts` / `tests/integration/conversation-tree.test.ts` / `tests/integration/conversation-normal-message.test.ts`
  - Conversation TreeのCT-1〜CT-19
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
