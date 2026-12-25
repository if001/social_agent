---
created_at: 2026-12-26
status: doing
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

## 確認結果

- FR-115は要求文だけでなく、D1/D2の設計文書も古かった。Issue 231でAgent Coreから`recentExperiences`が削除され、Issue 251で`recentView.lastFeeling`が削除された後も、旧Recent Experiences / previousAssessment / previousDesireを現在の入力として書いていた。
- FR-64の要求文はADR-18と現行PredictionLoopに一致する。足りないのは旧後処理の不在とMemoryWriteServiceへの一本化を直接示すテストである。

## Out of scope

- 新しいPredictionLoopやMemoryWriteの実装変更
- FR-115・FR-64以外の要件の意味変更

## 上流への反映

- `docs/D1/PROJECT_OVERVIEW.md`: ユーザー承認のもと、previousAssessment / Recent Experiencesの記述を現行prompt viewへ更新した。
- `docs/D2`の設計文書を更新し、Agent Core prompt viewの現在値（bounded histories、作動感情Episode、Desireなど）に合わせた。
- FR-115の要件文を更新し、テスト名の参照は維持した。
- FR-29 / FR-30 / FR-37 / NFR-1の旧Recent Experience表現も、histories / Tool Result viewの表現へ置き換えた。
