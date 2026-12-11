---
created_at: 2026-12-12
status: done
type: change
plan: []
requirements: [FR-130]
requires: agent
---

# 281 substrateViewを自己境界だけに絞る

## Background

substrateViewにtool取消不能性・Scheduled Task条件・会話制限・能力一覧が入り、
Tool/skill/runtimeの説明と重複していた。

## Scope

- substrateViewを、存在形式・物理境界・Memory/知識境界・Tool範囲の原則だけに変更
- capabilities/current tools/action cancellationの表示を削除
- testを更新

## Acceptance criteria

- [x] substrateViewからTool固有の詳細を削除する。
- [x] 自己境界が簡潔に表示される。
- [x] unit/integration testが通る。
