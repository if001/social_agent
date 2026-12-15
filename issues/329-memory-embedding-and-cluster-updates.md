---
created_at: 2026-12-15
status: created
type: change
plan: []
requirements: [FR-90, NFR-11]
requires: agent
---

# 329 Memoryのembedding同期化と更新時cluster再assignを実装する

## Background

新規Memoryのcluster assignmentは接続したが、Memory更新・reconciliationでは
embeddingをpendingへ戻し、cluster assignmentを解除しない。
またembeddingStatusのpending / failed前提が残っている。

## Dependencies

- 313
- 323

## Scope

- Memory保存・更新・reconciliation・splitでembeddingを同期生成する。
- provider / configがない場合だけembeddingをnullにする。
- provider設定時の生成失敗でMemory保存を失敗させる。
- embeddingStatusのpending / failed状態を削除する。
- Memory更新時に旧cluster assignmentを外し、新しいembeddingで再assignする。
- 同じEvent由来Memoryも個別にassignする。
- migration / testを更新する。

## Out of scope

- cluster同士のmerge（330）。
- Concern focus（331）。

## Acceptance criteria

- [ ] AC-1: Memory更新後のembeddingが準備済みになる。
- [ ] AC-2: Memory更新時にcluster assignmentが再作成される。
- [ ] AC-3: provider/configがない場合だけembeddingがnullになる。
- [ ] AC-4: pending / failed状態が存在しない。
- [ ] AC-5: testが通る。

## Tests

- FR-90 / NFR-11: Memory write / reconciliation integration test。
