# Debug UI 設計

## 1. 目的

Debug UI は、Agent の Event 処理を**読み取り専用**で観測するための運用 UI である。

目的:

- どの Event が、どの入力で、どのように処理されたかを追う
- Agent Core の判断と、その結果としての State / Concern / Memory の変化を分けて確認する
- commit 後の配送・Experience Integration・予測・派生 Event を確認する
- Conversation の Goal、status、counter、再開判断を確認する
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

### 4.0 ページ

URL ベースで4ページに分ける。

```text
/agents/:agentId/timeline
  Event タイムライン。kind / status filter、Event 詳細への遷移。

/agents/:agentId/events/:eventId
  Event 詳細。5ステップの処理フロー、前後 Event 移動。

/agents/:agentId/conversations
  Conversation 一覧、Conversation Tree、Idle Conversation Gate 履歴。

/agents/:agentId/state
  Self / Mood / Concern / Relationship / Reflection / Memory batch / Evidence resolution。
```

`/` は Agent 選択。`/agents/:agentId` は timeline として扱う。
History API により、browser back / reload でも同じページへ戻る。

### 4.1 ヘッダー

- Agent 選択
- 更新
- 最終更新時刻 / エラー

### 4.2 処理フロー

画面上部に5段階のフローを表示する。

```text
1. Event 発生
2. Agent Core 前処理
3. Agent Core
4. Core後処理
```

各段階はクリック可能で、Event 詳細の対応 section へスクロールする。

### 4.3 Agent overview

Event を選ぶ前、または Event 詳細の外側で、次を表示する。

- 現在の Self / State
- 現在の Concern
- Conversations
  - status / Goal / mode / turn / burst / cooldown / counterpart
- Idle Conversation Gate の判断
- Conversation Tree
- 予約されたタスク
- Memory（直近）
- Concern Activity
- Event trace 外の更新
- Reflection / Reflector attempts / Memory batch / Evidence resolution

### 4.4 Event 詳細

Event を選ぶと、次の5セクションを表示する。

#### 1. Event 発生

- Event の役割・Concern 経路
- 発火した Event
- 発話者 / 処理担当
- 状態

#### 2. Agent Core 前処理

- 受信 / Observation Gate
- Conversation Goal Composer
- Idle Conversation Gate
- 判断入力（Run 開始時の保存断面）

#### 3. Agent Core

- 3-1. Tool 実行
- 3-2. 評価・Desire・Action
- 3-3. Commit（内部処理）
  - status
  - run ID
  - Outbox 作成数
  - Mood / focused Concern の即時結果

#### 4. Core後処理

- 4-1. ConcernLifecycle
  - deactivated / created / derived / reviewed
- 4-2. Experience Integration
  - status / progressed / Memory / Relationship
- 4-3. 配送
- 4-4. 派生 Event
- 4-5. 予測 / G3
- 4-6. Scheduled Task

Concern の deactivate / create は Experience Integration ではなく、
commit 後の ConcernLifecycle が行う。

## 5. 表示規則

### 5.1 Agent Core の判断

カード「評価・Desire・Action」は、Agent Core の出力だけを表示する。

- Selected Concern
  - `focused` activity の Concern
  - focus / ID / status
- Feeling
- Desire
- Action
- failureReason

次は表示しない。

- `state_changes` の target / operation
- budget / model calls
- Tool 実行一覧
- raw JSON（詳細にだけ残す）

### 5.2 State / Concern / Memory

Step3 の末尾では同期 commit の Mood / focused Concern / Outbox 作成だけを表示する。
commit 後の ConcernLifecycle / Experience Integration は Step4 に表示する。

- Mood
  - 変化した感情だけ `before → after (+delta)`
- Concern
  - focused は Step3 の Commit
  - progressed は Step4 の Experience Integration
  - deactivated / created / derived / reviewed は Step4 の ConcernLifecycle
- Memory
  - operation 別の件数

`concernActivities` は「選ばれた Concern の一覧」ではない。
同じ Concern に対する `focused` と `progressed` が並ぶことがある。

### 5.3 Core後処理

- 配送
  - status / attempt / destination
- Experience Integration
  - status / applied / failureReason
- 派生 Event
  - event / summary / status
- 予測 / G3
  - predictions / evaluations / G3 tasks
- Scheduled Task
  - instruction / executeAt / status / failureReason

Experience Integration は Core後処理の一部であり、Core後処理全体ではない。

### 5.4 詳細表示

raw JSON は各カードの「詳細を表示」にだけ置く。
summary には人間が読める日本語ラベルを置く。

## 6. Conversation 表示

- Conversation は Agent 所有の Goal / mode / status / counter / cooldown を表示する。
- Conversation Tree は Discord の reply 親子を表示する。
- 親が保存前・取得範囲外・削除済みの message は「親不明 root」とする。
- 返信が続いた rally だけを表示する。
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
  - Event detail の decision / state changes / post-process
  - Conversation Tree / Idle Gate 表示
  - flow section と上部フローの対応
- page script の構文チェック
- `tsc` / `eslint`

## 9. 関連

- NFR-12
- AC-27
- ADR-9
- [Issue 145](issues/145-debug-ui-event-decision-changes-following.md)
- [Issue 146](issues/146-debug-ui-event-flow-alignment.md)
