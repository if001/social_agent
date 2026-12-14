---
created_at: 2026-12-15
status: done
type: change
plan: []
requirements: [FR-90, NFR-11]
requires: agent
---

# 313 Memory保存時のtopic cluster assignment serviceを追加する

## Background

cluster assignmentの判定関数とrepositoryはできたが、Memoryのembeddingを読み込んでclusterへassignするserviceがない。

## Dependencies

- 306
- 307
- 312

## Scope

- PostgresMemoryTopicAssignmentServiceを追加する。
- readyなMemoryのembeddingとsubjectを読み込む。
- observer以外のsubjectごとにclusterへassignする。
- 新規clusterのIDはMemory IDから決定的に作る。
- 既にassignmentがあるMemoryは再処理しない。
- integration testを追加する。

## Out of scope

- Memory保存transactionへの接続（303）。
- Memory更新時の旧assignment削除。
- pending / failed embeddingの処理（303）。

## Acceptance criteria

- [x] AC-1: readyなMemoryをclusterへassignできる。
- [x] AC-2: 2件目以降は類似度に応じて既存clusterまたは新規clusterになる。
- [x] AC-3: 再実行してもassignmentが重複しない。
- [x] AC-4: self subjectは対象外になる。
- [x] AC-5: testが通る。

## Tests

- FR-90 / NFR-11: assignment service integration test。
