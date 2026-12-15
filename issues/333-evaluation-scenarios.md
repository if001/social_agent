---
created_at: 2026-12-15
status: done
type: change
plan: []
requirements: [NFR-12, FR-90, FR-94]
requires: agent
---

# 333 PersonKnowingProfileとContinuous Driveの評価scenarioを追加する

## Background

新機能のunit / integration testはあるが、指定した評価scenarioとsemantic rubricは追加していない。

## Dependencies

- 316
- 331
- 329

## Scope

- name不足時のname-gap優先scenarioを追加する。
- 基本情報蓄積時のperson-depth / concern比較scenarioを追加する。
- active Concernを強制変更しないscenarioを追加する。
- hard assertion / semantic rubric / 80% pass条件で実行する。
- test artifactを確認する。

## Out of scope

- 新しいevaluation基盤。

## Acceptance criteria

- [x] AC-1: name / basic / person / concernのscenarioがある。
- [x] AC-2: active Concern非変更のscenarioがある。
- [x] AC-3: 既存の評価ルールで実行できる。
- [x] AC-4: testが通る。

## Tests

- NFR-12 / FR-90 / FR-94: evaluation scenario。


## 実装メモ

- PersonKnowingProfileの評価はContinuous Drive / Attention layerで行い、Agent Coreへprofileを渡さない既存制約を維持した。
- name-gap / basic-person / person-concernのbaseline-stateful pairとsemantic rubricを追加した。
- profile scenarioを既存`runEvaluation`へ渡すAttention layer executor / evaluatorをtestで用意し、artifactと80% pass条件を確認した。
- active Concernは2つのprofileでConcern lifecycleを実行し、active Concernが維持されることを確認した。
- 上流の要件・評価文書への反映はIssue 338で追跡する。
- レビュー: docs/work/reviews/2026-12-16-issue-333.md
