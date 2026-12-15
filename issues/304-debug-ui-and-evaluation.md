---
created_at: 2026-12-14
status: stop
type: change
plan: []
requirements: [NFR-12]
requires: agent
---

# 304 PersonKnowingProfileをDebug UIへ表示し評価を追加する

## Background

PersonKnowingProfileとContinuous Driveのscoreを確認できないと、質問優先度の挙動を検証できない。

## Dependencies

- 301
- 302
- 303

## Scope

- State pageへprofile、deficit、score、cluster count、任意のdisplayStageを表示する。
- Event pageへattentionCandidatesのscoreを表示する。
- Debug UIのself / relationships参照をperson_modelsへ移行する。
- 評価scenarioとsemantic rubricを追加する。

## Out of scope

- debug UIの大規模なデザイン変更。

## Acceptance criteria

- [ ] AC-1: State pageでPersonKnowingProfileとscoreを確認できる。
- [ ] AC-2: Event pageで候補scoreを確認できる。
- [ ] AC-3: name不足、基本情報蓄積、person-depth、concernの評価scenarioがある。
- [ ] AC-4: 既存のhard assertion / semantic rubric pass条件で実行できる。

## Tests

- NFR-12: Debug UI unit test。
- FR-90 / FR-94: evaluation scenario。

## 分割後

残りのScopeを分割した。

- 332 debug ui remaining profile
- 333 evaluation scenarios
