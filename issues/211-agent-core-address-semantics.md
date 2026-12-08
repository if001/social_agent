---
created_at: 2026-12-08
status: done
type: change
plan: []
requirements: [FR-91]
requires: agent
---

# 211 Agent Core に宛先情報の意味を渡す

## Background

addressedTo / replyTo は Agent Core の `observation.content` に入るが、
説明は social-message に偏っており、system prompt と user-message では
意味・判定順が不足していた。

## Scope

- system prompt に event.observation.content の宛先fieldを追加
- social-message の宛先判定順を明確化
- user-message に宛先節を追加
- Agent Core view に addressedTo / replyTo が残るtestを追加

## Acceptance criteria

- [x] AC-211-1: Agent Coreが宛先fieldを受け取る。
- [x] AC-211-2: peer / user の両skillで同じ判定順を説明する。
- [x] AC-211-3: unknownを推測しない。
- [x] AC-211-4: 関連testが通る。
