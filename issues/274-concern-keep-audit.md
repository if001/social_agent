---
created_at: 2026-12-11
status: done
type: change
plan: []
requirements: [FR-25, NFR-12]
requires: agent
---

# 274 Concern keepを監査しclose条件を具体化する

## Background

Concern Reviewがkeepを返してもActivityが残らず、Debug UIで判定結果を確認できなかった。
Commitmentがあるだけでkeepしやすい条件も、今回の会話ではcloseが期待された。

## Scope

- ConcernLifecycleRepository.recordReviewを追加
- keep時にkind=reviewed/direction=keepを保存
- Commitmentは未完了の具体的次行為がある場合だけkeep
- satisfiedで定期配信の継続自体を次行為にしない
- Debug UIを4-1 Experience Integration、4-2 ConcernLifecycle結果へ並べ替え

## Acceptance criteria

- [x] keepがConcern Activityに残る。
- [x] Debug UIでkeep/close/createを確認できる。
- [x] Commitmentだけではkeepしない。
- [x] 全testが通る。
