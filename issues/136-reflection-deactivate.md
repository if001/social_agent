---
id: 136
title: Reflection の deactivate / stale close を ConcernLifecycle.deactivate に移行する
status: done
type: change
dependencies: [128, 130, 135]
---

# 136 Reflection の deactivate / stale close を ConcernLifecycle.deactivate に移行する

## 背景

#135 で Experience Integration は `ConcernLifecycle.deactivate` に移行したが、
Reflection はまだ `ConcernLifecycleService.reconcile` と `#closeStaleConcerns` で
Concern を直接 inactive にしていた。Reflector の deactivate 後の次Concernも
`previousCloseReason: "superseded"` 固定で create していた。

## スコープ

- 通常 Reflection commit の deactivate を `ConcernLifecycle.deactivate` に移行する。
- targeted Concern Reflector の deactivate を移行する。
- stale close を `deactivate(explicitReason: "stale")` に移行する。
- `closed` のときだけ create し、`previousCloseReason` に実際の理由を渡す。
- close / create Activity に `reflectionId` を保存する。
- 旧 `#closeStaleConcerns` の直接 transition を削除する。

## 実装メモ（完了）

- 通常 Reflection / targeted Concern / stale close の deactivate を `ConcernLifecycle.deactivate` に移行した。
- 旧 `#closeStaleConcerns` と直接 inactive 化を削除した。
- close / create Activity に `reflectionId` を保存する。
- レビュー: `docs/work/reviews/2026-11-30-issue-136.md`。

## Acceptance criteria

- [x] AC-136-1: 通常 Reflection の deactivate が `ConcernLifecycle.deactivate` を通る。
- [x] AC-136-2: targeted Concern の deactivate が同じ経路を通る。
- [x] AC-136-3: stale close が `explicitReason: "stale"` で行われる。
- [x] AC-136-4: `closed` のときだけ create し、`previousCloseReason` が一致する。
- [x] AC-136-5: 直接 inactive 化する旧経路が残らない。
- [x] AC-136-6: Reflection integration test が通る。
