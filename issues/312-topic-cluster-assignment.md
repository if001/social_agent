---
created_at: 2026-12-15
status: done
type: change
plan: []
requirements: [FR-90, FR-94]
requires: agent
---

# 312 topic clusterのassign判定を実装する

## Background

Memoryのembeddingから既存clusterへ追加するか、新規clusterを作るかの判定が必要である。

## Dependencies

- 300
- 307

## Scope

- cosine similarityによる既存clusterの選択を実装する。
- threshold未満なら新規clusterを作る。
- 既存clusterへ追加する場合、centroidとsizeを更新する。
- embedding model / dimensionが異なるclusterを候補にしない。
- unit testを追加する。

## Out of scope

- DBへの永続化とMemory保存への接続（303）。
- clusterのsplit。
- cluster同士のmergeアルゴリズム。

## Acceptance criteria

- [x] AC-1: 類似したembeddingは既存clusterへassignされる。
- [x] AC-2: 類似しないembeddingは新規clusterになる。
- [x] AC-3: centroidとsizeが更新される。
- [x] AC-4: model / dimensionが異なるclusterは使わない。
- [x] AC-5: testが通る。

## Tests

- FR-90: cluster assignment unit test。
