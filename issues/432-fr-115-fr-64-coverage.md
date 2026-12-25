---
created_at: 2026-12-26
status: created
type: change
plan: []
requirements: [FR-115, FR-64]
requires: agent
---

# 432 FR-115とFR-64の要件カバレッジを現行設計に合わせる

## Background

Issue 431でtrace_checkのWARNを解消するため、FR-115とFR-64を参照するテストを追加した。ただし、どちらも要件の全範囲を検証していない。

- FR-115は`previousAssessment`やRecentExperience完全Recordを前提とするが、現在のAgent Core Prompt viewはbounded histories / emotionEpisodesとdesireなどで構成される。
- FR-64はPredictionLoopの独立性と予測出力にMemory候補が含まれないことは確認しているが、旧後処理の不在とMemoryWriteServiceへの一本化は直接は検証していない。

## Scope

- FR-115とFR-64の要件文が現在の設計・実装と一致しているか確認する
- 要件文を更新するか、現行の振る舞いを検証するtestを追加する
- 必要ならTest Strategyの該当行を更新する

## Acceptance criteria

- [ ] AC-432-1: FR-115とFR-64の要件文が現在の設計・実装と一致する。
- [ ] AC-432-2: 各要件の主要な振る舞いを検証するtestがあるか、未検証部分をIssueに記録する。
- [ ] AC-432-3: trace_checkのERROR/WARNが増えない。
