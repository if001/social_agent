---
created_at: 2026-12-12
status: done
type: change
plan: []
requirements: [FR-25, NFR-12]
requires: agent
---

# 283 Concern ReviewをkeepReviewCountへ単純化する

## Background

eventsSinceProgressはConcernと無関係なMemoryでリセットされ、停滞判定に使えなかった。
また最新Reviewから遡るconsecutiveKeepsは現在のkeepを含むと常に1になる。

## Scope

- ConcernReviewSignalsをkeepReviewCountだけに削除
- 過去のreviewed/keep Activity数を数える
- 5回以上keepでcloseを強く検討
- 1回のkeepではcloseしない
- Debug UIにkeepReviewCountとdirectionを表示
- docs/test更新

## Acceptance criteria

- [x] keepReviewCountがReview入力になる。
- [x] 1回keepではcloseしない。
- [x] 5回以上でcloseを検討する。
- [x] 全unit/integration testが通る。
