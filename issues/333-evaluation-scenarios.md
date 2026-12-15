---
created_at: 2026-12-15
status: created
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

- [ ] AC-1: name / basic / person / concernのscenarioがある。
- [ ] AC-2: active Concern非変更のscenarioがある。
- [ ] AC-3: 既存の評価ルールで実行できる。
- [ ] AC-4: testが通る。

## Tests

- NFR-12 / FR-90 / FR-94: evaluation scenario。
