---
created_at: 2026-12-25
status: done
type: change
plan: []
requirements: []
requires: agent
---

# 431 trace_checkのERRORとWARNを解消する

## Background

`trace_check.py`がERROR 3件、WARN 15件を報告している。ERRORはIssueローカルの受け入れ番号をグローバルAC IDとして参照している箇所、WARNは要件の由来ID不足と、要件IDをテストから参照していない項目である。

## Scope

- 3件の未定義AC参照を実在する要件IDへ置き換える
- 過去のIssueの検査メモにある未定義AC参照を除去する
- 由来のないFR-82、FR-85、FR-93、NFR-23へ、根拠に合う上流IDまたは追加根拠を付ける
- FR-46、FR-56、FR-64、FR-66、FR-67、FR-70、FR-74、FR-75、FR-85、FR-96、FR-115を参照するテストを確認し、既存testへIDを付けるか、必要なテストを追加する
- Test Strategyの対応を実態へ合わせる

## Out of scope

- 要件の意味の変更
- 実装されていない機能の新規実装

## Acceptance criteria

- [x] AC-431-1: trace_checkのERRORが0件になる。
- [x] AC-431-2: trace_checkのWARNが0件になる。
- [x] AC-431-3: 既存の検証を弱めず、型検査と関連testが通る。

## 上流への反映

- `docs/D2/REQUIREMENTS.md`: FR-82、FR-85、NFR-23の由来を補い、FR-93の根拠をD-59へした。
- `docs/D2/design/system-implementation.md`: Concernの現在状態・履歴の分離をD-59として記録した。
- `docs/D2/TEST_STRATEGY.md`: 今回参照したFRのtest割当を更新した。
- `docs/D2/DOCUMENTATION_PLAN.md`: system-implementationのID範囲へD-59を追加した。

## 実装メモ

- 未定義のIssue固有AC参照を、現在のFR/NFR IDへ置き換えた。
- 由来不足の4要件へ根拠を追加した。
- WARN対象の11要件へテスト参照を追加した。
- FR-115とFR-64の要件全体の検証範囲はIssue 432で確認する。
- レビュー記録: `docs/work/reviews/2026-12-26-issue-431.md`
- 分析記録: `docs/work/analyze/2026-12-26-431-change.md`
