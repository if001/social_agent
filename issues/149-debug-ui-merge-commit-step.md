---
created_at: 2026-12-02
status: done
type: change
plan: []
requirements: [NFR-12]
requires: agent
---

# 149 Debug UI の commit ステップを Agent Core に統合する

元計画：なし（2026-12-02 の Debug UI レビュー）

## Background

Debug UI は Event 詳細を5段階で表示しているが、4. Commit / State 変化は
Agent Core の結果を永続化する内部境界であり、独立した大きなカードとして
見せる必要性が低い。

- focused Concern は Agent Core の判断として表示できる
- Mood は即時変化として表示できる
- Outbox 作成は配送の前提として確認できる

## Dependencies

- #148

## Scope

- Event 詳細を4段階にする
  1. Event 発生
  2. Agent Core 前処理
  3. Agent Core
  4. Core後処理
- Step3 の末尾に `3-3. Commit（内部処理）` を追加
  - event status
  - run ID
  - Outbox 作成数
  - focused Concern / Mood は既存の判断・変更表示で確認
- Step4 の Core後処理を再番号化
  - 4-1 ConcernLifecycle
  - 4-2 Experience Integration
  - 4-3 配送
  - 4-4 派生 Event
  - 4-5 予測 / G3
  - 4-6 Scheduled Task
- Timeline 上部のフローも4段階に更新

## Out of scope

- Runtime / commit の変更
- DB schema 変更
- Commit の監査データ削除

## 実装メモ（完了）

- Event 詳細を4段階にした。
- Step3 の末尾に Commit 結果を追加した。
- Step4 を Core後処理にし、4-1〜4-6 に再番号化した。
- レビュー: `docs/work/reviews/2026-12-02-issue-149.md`。

## Acceptance criteria

- [x] AC-149-1: Event 詳細が4段階になる。
- [x] AC-149-2: Step3 に Commit 結果が表示される。
- [x] AC-149-3: Step4 が Core後処理になる。
- [x] AC-149-4: Timeline のフローが4段階になる。
- [x] AC-149-5: test / tsc / lint が通る。

## Tests

- NFR-12: 4段階の見出し。
- NFR-12: Step3 の commit 結果。
- NFR-12: Core後処理の6サブカード。
