---
created_at: 2026-12-14
status: done
type: change
plan: []
requirements: [FR-90, FR-94]
requires: agent
---

# 308 PersonKnowingProfileの計算を実装する

## Background

basicCoverage / topicBreadth / topicDepth / personModelCoverageを
設定した式で計算できるようにする。

## Dependencies

- 300
- 305
- 307

## Scope

- PersonKnowingProfileの型を追加する。
- basicCoverageを計算する。
- topicBreadth / topicDepth / topicBalanceを計算する。
- personModelCoverageを計算する。
- personCoverageを計算する。
- unit testを追加する。

## Out of scope

- cluster assignment（303）。
- Attention候補（303）。
- Debug UI（304）。
- DBからの読み込み。

## Implementation notes

- 数式と初期値は `docs/work/notes/2026-12-14-knowing-stage-layers.md` に従う。
- self person_modelはprofile対象外。
- clusterはsize 1から、topicはsize 2以上。
- topicDepthとtopicBreadthは0..1に正規化する。

## Acceptance criteria

- [x] AC-1: core fieldのstatusからbasicCoverageを計算できる。
- [x] AC-2: cluster sizeからtopicBreadth / topicDepth / topicBalanceを計算できる。
- [x] AC-3: person_model aspectsからpersonModelCoverageを計算できる。
- [x] AC-4: self modelをprofile対象から除外できる。
- [x] AC-5: testが通る。

## Tests

- FR-90 / FR-94: profile calculation unit test。
