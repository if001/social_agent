---
created_at: 2026-12-12
status: done
type: change
plan: []
requirements: [FR-25, NFR-12]
requires: agent
---

# 282 Concern ReviewへeventsSinceProgressを追加し結果を表示する

## Background

Concernが5Event以上進展していなくてもkeepされ続ける問題があった。
またkeep/closeの結果がDebug UIで追いにくかった。

## Scope

- ConcernReviewSignalsへeventsSinceProgress / lastProgressAtを追加
- 最後の新MemoryからのEvent数を算出
- 5Event以上はcloseを強く検討
- Commitmentだけをkeep理由にしない
- reviewed Activityのdirection/reasonをDebug UIへ表示
- test更新

## Acceptance criteria

- [x] eventsSinceProgressがReview入力へ入る。
- [x] 5Event以上でcloseを検討する。
- [x] keep/closeのdirectionと理由が見える。
- [x] 全testが通る。
