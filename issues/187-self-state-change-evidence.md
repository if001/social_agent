---
created_at: 2026-12-05
status: created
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

## Decision needed

- `state_changes` に Reflection 用の source を追加するか
- `state_changes.run_id` を nullable にするか、別の evidence 経路を作るか
- self 更新の before / after をどこに監査保存するか

## Acceptance criteria

- [ ] AC-187-1: Reflection の self 更新が semantic な変更証拠として残る。
- [ ] AC-187-2: SelfChange が self 更新だけで起動する。
- [ ] AC-187-3: raw before / after / ID をモデルへ渡さない。
