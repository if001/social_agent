---
created_at: 2026-12-05
status: done
type: change
plan: []
requirements: [FR-129]
requires: human
---

# 187 Self 更新を state_changes に記録する

## Background

FR-129 は self / relationships / concerns の実変更を `state_changes` から
SelfChange へ渡す。しかし現状の `state_changes.run_id` は `agent_runs` を参照し、
Reflection の self 更新は `state_changes` を書いていない。
そのため Issue 184 の guard では self 更新だけの Session を検出できない。

## Decision（2026-12-06）

- `state_changes` は Agent Run の監査ログとして維持する。
- Reflection の self 変更は `self_changes` / `self_change_records` に保存する。
- `state_changes.run_id` は変更しない。

## 実装メモ（完了）

- `refresh` が self の変化を検出し、`stateChanges` に semantic な self 変更を追加する。
- `self_change_records` に self field の before / after を保存する。
- レビュー: `docs/work/reviews/2026-12-05-issue-187.md`。

## Acceptance criteria

- [x] AC-187-1: Reflection の self 更新が semantic な変更証拠として残る。
- [x] AC-187-2: SelfChange が self 更新だけで起動する。
- [x] AC-187-3: raw before / after / ID をモデルへ渡さない。
