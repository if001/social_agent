---
created_at: 2026-12-26
status: doing
type: change
plan: []
requirements: [FR-115, FR-64, FR-85]
requires: agent
---

# 432 FR-115の要件文書を現行Agent Core Prompt viewに合わせ、FR-64のテスト範囲を確認する

## Background

Issue 431でtrace_checkのWARNを解消するため、FR-115とFR-64を参照するテストを追加した。その後、FR-115の要件文と設計文書が、Issue 231での`recentExperiences`削除、Issue 251での`lastFeeling` / `previousAssessment`削除を反映していないことを確認した。FR-64の要件は現行設計に合うが、旧後処理の不在とMemoryWriteServiceへの一本化を直接検証するテストはない。

## Scope

- FR-115の要件文とAgent Core Prompt viewに関するD1/D2の記述を現行のbounded prompt viewに合わせる
- FR-115のテストを現行prompt viewの項目に合わせる
- FR-64の既存test範囲を確認し、直接検証できていない部分を記録する
- 上記に付随して、FR-85と設計文書に残るAgent CoreがDesireを出力する旧記述を直す

## Out of scope

- 新しいPredictionLoopやMemoryWriteの実装変更
- 残ったRecent ExperienceとMoodの旧記述（Issue 433で確認する）
- 新しい機能の実装変更

## 確認結果

- FR-115は要求文だけでなくD1/D2の設計文書も古かった。Issue 231でAgent Coreから`recentExperiences`が削除され、Issue 251で`recentView.lastFeeling`が削除された後も、旧Recent Experiences / previousAssessment / previousDesireを現在の入力として書いていた。
- 現行のAgent Core Prompt viewは、現在Event、Desire、DesirePolicy、expressionPolicy、bounded histories、作動集合の感情Episode、processStateなどで構成する。
- FR-64の要求文はADR-18と現行PredictionLoopに一致する。追加したtestは予測出力にMemory候補を含めないこととPredictionLoopを直接使った独立性を確認する。旧continuity / memory分割後処理の不在とMemoryWriteServiceへの一本化は、コード構造と利用箇所の確認に留まり、直接のbehavior testはない。

## Acceptance criteria

- [x] AC-432-1: FR-115とFR-64の要件文が現在の設計・実装と一致する。
- [x] AC-432-2: FR-115の現行prompt viewを検証するtestがあり、FR-64の未検証部分をこのIssueに記録した。
- [x] AC-432-3: trace_checkのERROR/WARNが増えない。

## 上流への反映

- `docs/D1/PROJECT_OVERVIEW.md`: ユーザー承認のもと、previousAssessment / Recent Experiencesと旧Desire出力の記述を現行prompt view・Desire Selector・Actionへ更新した。
- `docs/D2/REQUIREMENTS.md`: FR-115を現行prompt viewの内容へ更新した。
- `docs/D2`の設計文書: Agent Core Prompt view、histories、作動感情Episodeの記述へ更新し、旧previousAssessment / recentViewを削除した。Agent CoreがDesireを出力する記述もDesire Selectorの責務へ直した（FR-85を含む）。
- FR-29、FR-30、FR-37、NFR-1の旧Recent Experience表現は意味を確認できないため変更せず、Issue 433へ切り出した。

## 実装メモ

- `tests/contract/agent-core-prompt-view.test.ts`のFR-115 testへDesire、DesirePolicy、expressionPolicy、processStateのassertを追加した。
- FR-64のbehavior testはIssue 431ですでに追加したPredictionLoop / prediction contractの内容を維持した。旧後処理の不在・単一writerの直接検証は残課題として上に記録した。
- レビュー記録: `docs/work/reviews/2026-12-26-issue-432.md`
- 分析記録: `docs/work/analyze/2026-12-26-432-change.md`
