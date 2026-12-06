---
created_at: 2026-12-06
status: done
type: bug
plan: []
requirements: [FR-39, FR-45]
requires: agent
---

# 195 起動時に idle / reflection / concern-formation schedule を補完する

## Background

BotHost は起動時に `ensureConcernFormation` だけを呼ぶ。
`autonomous_schedules` から idle / reflection 行が消えると、
Scheduler はそれらを claim できず、idle Event が永久に発生しない。

production では実際に concern-formation の2行しか存在しなかった。

## Scope

- 起動時に3種類の schedule を冪等に補完
- 既存 next_due_at は変更しない
- 消失時の再作成を test

## 実装メモ（完了）

- 起動時の補完を3種類へ拡張した。
- レビュー: `docs/work/reviews/2026-12-05-issue-195.md`。
- 既存の起動中プロセスは再起動が必要。

## Acceptance criteria

- [x] AC-195-1: idle / reflection / concern-formation が起動時に補完される。
- [x] AC-195-2: 既存 schedule の next_due_at を変更しない。
- [x] AC-195-3: 再実行しても重複しない。
