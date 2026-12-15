---
created_at: 2026-12-15
status: created
type: change
plan: []
requirements: [FR-90, NFR-11]
requires: agent
---

# 330 topic clusterのmergeを実装する

## Background

cluster assignmentは実装済みだが、cluster同士のmergeは未実装である。
また新しいcluster作成時のmerge条件はthresholdの意味が曖昧なままである。

## Dependencies

- 329

## Scope

- merge thresholdとassign thresholdの関係を確定する。
- 新しいcluster作成時またはcentroid更新時にmerge候補を確認する。
- 既存clusterをmergeし、assignmentとcentroid/sizeを更新する。
- mergeで消えたclusterのassignmentを再配線する。
- unit / integration testを追加する。

## Out of scope

- split（v1では実装しない）。
- Concern focus（331）。

## Acceptance criteria

- [ ] AC-1: 近いclusterがmergeされる。
- [ ] AC-2: merge後のcentroidとsizeが正しい。
- [ ] AC-3: assignmentがmerge先を指す。
- [ ] AC-4: testが通る。

## Tests

- FR-90 / NFR-11: cluster merge unit / integration test。
