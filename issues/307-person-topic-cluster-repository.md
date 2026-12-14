---
created_at: 2026-12-14
status: done
type: change
plan: []
requirements: [FR-90, NFR-11]
requires: agent
---

# 307 PersonTopicClusterRepositoryを実装する

## Background

topic clusterとassignmentを読み書きするrepositoryが必要である。
cluster assignmentはincremental clusteringで使用する。

## Dependencies

- 300
- 305

## Scope

- PostgresPersonTopicClusterRepositoryを実装する。
- list / upsert / removeを実装する。
- subject_idをapplication validationする。
- integration testを追加する。

## Out of scope

- clustering algorithm。
- Memory保存への接続。
- profile計算。

## Acceptance criteria

- [x] AC-1: clusterとassignmentを読み書きできる。
- [x] AC-2: cluster削除でassignmentがcascade削除される。
- [x] AC-3: subject_idをvalidateする。
- [x] AC-4: testが通る。

## Tests

- FR-90: repository integration test。
- NFR-11: schema / cascade test。
