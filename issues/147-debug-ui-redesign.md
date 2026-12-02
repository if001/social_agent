---
created_at: 2026-12-02
status: done
type: change
plan: []
requirements: [NFR-12]
requires: agent
---

# 147 Debug UI を Timeline / Event / Conversations / State に再設計する

元計画：なし（2026-12-02 の Debug UI 全体レビュー）

## Background

現在の Debug UI は1ページに Timeline、Event 詳細、Conversation、State、
Reflection、Memory batch、Evidence resolution が混在している。

- URL が Agent / Event を表さず、Deep link・reload・戻るが弱い
- Event 詳細のカードが多く、判断・変化・後処理の位置づけが分かりにくい
- raw JSON が summary に近い
- Reflection など通常 Event 確認に不要な情報が同じ画面にある
- Conversation Tree と Event trace の行き来が弱い
- Event 一覧に filter がない

## Dependencies

- #145（Event 詳細の decision / changes / post-process view）
- #146（処理フローとの対応）

## Scope

### ページ構成

URL ベースで4ページに分割する。

```text
/agents/:agentId/timeline
/agents/:agentId/events/:eventId
/agents/:agentId/conversations
/agents/:agentId/state
```

`/` は Agent 選択。
`/agents/:agentId` は timeline へ redirect する。

### Timeline

- Event 一覧
- kind / status filter
- time / kind / actor / summary / Desire-Action / status
- 行クリックで Event 詳細
- conversation correlation への表示

### Event 詳細

- header: time / kind / actor / status / correlation
- At a glance: Selected Concern / Desire / Action / 主な変化 / 失敗
- 5ステップの縦 stepper
  1. Event 発生
  2. Agent Core 前処理
  3. Agent Core
  4. Commit / State 変化
  5. Core後処理
- 前後 Event への移動
- raw JSON は `details` の最深部

### Conversations

- Conversation 一覧
  - Goal / mode / status / turn / burst / cooldown / counterpart
- Conversation Tree
- 各 message から Event 詳細へ
- Idle Conversation Gate の判断履歴

### State

- Self / Mood / active Concern / Relationship
- Reflection / Reflector attempts / Memory batch / Evidence resolution
- Event 詳細から maintenance 情報を分離する

### Server

- `/agents/:id/...` は Debug UI shell を返す
- 既存 API は維持
- 読み取り専用・Agent ownership filter を維持
- History API でページ遷移
- browser back / reload で同じ画面へ戻る

## Out of scope

- 新しい DB query の追加
- Debug UI からの書込み
- Agent Core / Runtime の変更
- 過去 Event の backfill

## Implementation notes

- `page.ts` は shell + router に作り直す。
- View は `timeline-view.ts`, `event-page-view.ts`, `conversation-page-view.ts`, `state-page-view.ts` に分離する。
- Event 詳細は #145 の `event-view.ts` を再利用する。
- CSS は1つの shell にまとめる。
- raw JSON は details にだけ置く。
- 既存 page test を新構成へ更新する。
- 旧 Debug UI の1ページ構成は残さない。

## 実装メモ（完了）

- `page.ts` を shell + browser router に作り直した。
- `/agents/:id/timeline` / `events/:eventId` / `conversations` / `state` を追加した。
- Event 詳細を5ステップにし、前後 Event 移動を追加した。
- Conversations / State を独立ページにした。
- raw JSON は details にだけ残した。
- レビュー: `docs/work/reviews/2026-12-02-issue-147.md`。

## Acceptance criteria

- [x] AC-147-1: `/agents/:id/timeline` が表示できる。
- [x] AC-147-2: Timeline から Event 詳細へ遷移できる。
- [x] AC-147-3: `/agents/:id/events/:eventId` が Deep link で表示できる。
- [x] AC-147-4: Event 詳細が5ステップで表示される。
- [x] AC-147-5: `/agents/:id/conversations` で Conversation Tree を確認できる。
- [x] AC-147-6: `/agents/:id/state` で State と maintenance を確認できる。
- [x] AC-147-7: 前後 Event 移動と browser back / reload が機能する。
- [x] AC-147-8: raw JSON は details にだけ表示される。
- [x] AC-147-9: 読み取り専用・Agent ownership・HTML escape を維持する。
- [x] AC-147-10: page / server / unit test、tsc、lint が通る。

## Tests

- NFR-12: shell が4ルートを返す。
- NFR-12: timeline filter と event link。
- NFR-12: event deep link の5ステップ。
- NFR-12: conversation tree と event link。
- NFR-12: state / maintenance の分離。
- NFR-12: raw JSON が details 内だけ。
