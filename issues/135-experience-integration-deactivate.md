---
id: 135
title: Experience Integration の deactivate を ConcernLifecycle.deactivate に移行する
status: done
type: change
dependencies: [130, 128]
---

# 135 Experience Integration の deactivate を ConcernLifecycle.deactivate に移行する

## 背景

#130 は Experience Integration の deactivate 後に `create` を追加しただけで、
close 自体は `postgres-experience-integration` の `applyOutcome` が直接行っていた。
このため `ConcernLifecycle.deactivate` の LLM review / signals を通らず、
close reason も保存されず、`create` の `previousCloseReason` が固定 `"superseded"` になっていた。

設計メモ §3.2 / §3.5 に従い、FocusConcern の deactivate は
`ConcernLifecycle.deactivate({ trigger: "post-event", observation?, experience?, evidenceMemoryIds? })`
に渡し、`closed` のときだけ `create` する。

## スコープ

- `ExperienceIntegration.processReserved` で `deactivate` を呼ぶ。
- `PostgresExperienceIntegrationRepository.apply` から deactivate の直接 transition を削除する。
- `applyOutcome` の deactivate 分岐を削除する。
- `create` の `previousCloseReason` に `closed.reason` を渡す。
- FocusConcern の deactivate は「review に回す候補」として prompt を更新する。
- test / debug 表示を更新する。

## 実装メモ（完了）

- Experience Integration は `ConcernLifecycle.deactivate({ trigger: "post-event", observation, experience, concernId, eventId, runId, now })` を呼び、`closed` のときだけ `create` する。
- `applyOutcome` から deactivate 分岐を削除し、Experience Integration の直接 close を完全に削除した。
- `create.previousCloseReason` は `closed.reason` を使う。
- retry 時に別の active Concern を閉じないための `concernId`、debug 監査用の `eventId` / `runId` を追加した。
- レビュー: `docs/work/reviews/2026-11-30-issue-135.md`。

## Acceptance criteria

- [x] AC-135-1: Experience Integration が `ConcernLifecycle.deactivate` を呼ぶ。
- [x] AC-135-2: review が keep の場合は close も create もしない。
- [x] AC-135-3: close の場合は `closed.reason` を `create.previousCloseReason` に渡す。
- [x] AC-135-4: `postgres-experience-integration` に直接 deactivate 経路がない。
- [x] AC-135-5: Experience Integration / integration test が通る。
