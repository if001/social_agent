---
created_at: 2026-12-08
status: done
type: change
plan: []
requirements: [FR-43, FR-45]
requires: agent
---

# 200 previousDesire を active Concern に紐づける

## Background

previousDesire がどの Concern のものか記録されておらず、
Concern が変わっても古い Desire を引き継げる。
agent_runs に active Concern を記録し、別Concern由来かを Agent Core に伝える。
idle では previousDesire を渡さず、現在の active Concern から選ぶ。

## Scope

- agent_runs.active_concern_id を追加
- previousDesire.fromDifferentConcern を追加
- idle では previousDesire を渡さない
- prompt に別Concern由来の扱いを追加
- migration / test

## 実装メモ（完了）

- active_concern_id と fromDifferentConcern を追加した。
- idle では previousDesire を渡さない。
- レビュー: `docs/work/reviews/2026-12-05-issue-200.md`。

## Acceptance criteria

- [x] AC-200-1: Agent Run に active Concern が記録される。
- [x] AC-200-2: 別Concern由来の previousDesire が分かる。
- [x] AC-200-3: idle では previousDesire を渡さない。
- [x] AC-200-4: 既存 test が通る。
