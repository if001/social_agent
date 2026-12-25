---
created_at: 2026-12-25
status: doing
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

- [ ] AC-431-1: trace_checkのERRORが0件になる。
- [ ] AC-431-2: trace_checkのWARNが0件になる。
- [ ] AC-431-3: 既存の検証を弱めず、型検査と関連testが通る。
