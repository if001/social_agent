---
created_at: 2026-12-13
status: done
type: fix
plan: []
requirements: [FR-90]
requires: agent
---

# 292 reflection_tool_executionsでperson-basic targetを許可する

## Background

person-basic Reflectionが`skill_read`を実行すると、
`reflection_tool_executions.target`のcheck制約に`person-basic`がなく、
Tool実行監査のinsertが失敗していた。

外側では`Reflection has retryable target failures`とだけ見え、原因が分かりにくかった。

## Scope

- reflection_tool_executionsのtarget checkへ`person-basic`を追加
- migration追加
- person-basicのtool execution保存をintegration testで確認

## Acceptance criteria

- [x] person-basicのTool実行監査を保存できる。
- [x] migrationがtest DBへ適用される。
- [x] testが通る。
