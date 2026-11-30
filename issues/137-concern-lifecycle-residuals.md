---
id: 137
title: Concern lifecycle の残存旧経路・旧表現を整理する
status: done
type: change
dependencies: [130, 135, 136]
---

# 137 Concern lifecycle の残存旧経路・旧表現を整理する

## 背景

設計メモの監査で、実装本体は `deactivate` / `create` に移行済みだが、
skills / scheduler の説明、純粋 helper、state 置換に旧表現・旧経路の余地が残っていた。

## スコープ

- skill / scheduler / comment の「派生」「ConcernFormationModel」を現行 lifecycle に更新する。
- `ConcernLifecycleService` から未使用の deactivate / reconcile deactivate 分岐を削除する。
- `ConcernRepository.replace` は init / reset / state materialization 用の low-level API として残し、
  lifecycle close との境界を監査する。guard は既存 state materialization を壊すため follow-up とする。
- test を更新する。

## 実装メモ（完了）

- skills / scheduler / comment の旧 `ConcernFormationModel` / 派生前提を更新した。
- `ConcernLifecycleService` から未使用の deactivate / reconcile deactivate 分岐を削除した。
- `ConcernRepository.replace` の guard は、初期化・reset・既存 state materialization test を壊すため見送り。
  - `replace` は close 判断ではなく state materialization であり、lifecycle close は `deactivate` を使う。
  - guard を厳格化する場合は init/reset の bypass 設計を含む別 Issue とする。
- レビュー: `docs/work/reviews/2026-11-30-issue-137.md`。

## Acceptance criteria

- [ ] AC-137-1: skills / scheduler に旧 `ConcernFormationModel` / 派生前提が残らない。
- [ ] AC-137-2: `ConcernLifecycleService` に deactivate の直接 helper が残らない。
- [x] AC-137-3: `ConcernRepository.replace` の active→inactive 経路を residual risk として確認し、follow-up に記録した。
- [x] AC-137-4: init / reset / state materialization と lifecycle close の境界を整理した。
- [ ] AC-137-5: typecheck / unit / integration / system / trace が通る。
