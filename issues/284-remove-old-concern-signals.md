---
created_at: 2026-12-12
status: done
type: chore
plan: []
requirements: [FR-123]
requires: agent
---

# 284 Concern Reviewから旧signal参照を削除する

## Background

keepReviewCountへ移行した後も、prompt/requirementsに
eventsSinceProgress等の旧signal参照が残っていた。

## Scope

- Concern Review promptからcommitmentFlag参照を削除
- Requirements/実装設計の旧signal・stale記述をkeepReviewCountへ更新
- FR-123をkeepReviewCount契約へ更新

## Acceptance criteria

- [x] prompt/skill/current docsに旧signalが残らない。
- [x] 全unit/integration testが通る。
