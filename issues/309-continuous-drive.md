---
created_at: 2026-12-14
status: done
type: change
plan: []
requirements: [FR-90, FR-94]
requires: agent
---

# 309 Continuous Driveのscore計算を実装する

## Background

PersonKnowingProfileからname-gap / basic-gap / person-depth / concernの強さを計算できるようにする。

## Dependencies

- 308

## Scope

- Continuous Driveのweight型と初期値を追加する。
- nameDeficit / basicDeficit / personDeficit / basicRampを計算する。
- nameScore / basicScore / personScore / concernScoreを計算する。
- unit testを追加する。

## Out of scope

- Attention候補の生成・置換（303）。
- Desire Selectorへの反映（303）。
- Debug UI（304）。

## Implementation notes

数式と初期値は `docs/work/notes/2026-12-14-knowing-stage-layers.md` に従う。
MoodはDrive scoreへ混ぜない。

## Acceptance criteria

- [x] AC-1: profileから各Drive scoreを計算できる。
- [x] AC-2: basicCoverageが上がるにつれてname/basic scoreが下がり、person scoreが上がる。
- [x] AC-3: personCoverageが上がるにつれてperson scoreが下がり、concern scoreが上がる。
- [x] AC-4: weightを差し替えられる。
- [x] AC-5: testが通る。

## Tests

- FR-90 / FR-94: Continuous Drive unit test。
