---
created_at: 2026-12-11
status: done
type: change
plan: []
requirements: [FR-33]
requires: agent
---

# 271 LLMへ渡るTool schemaとvalidation detailを検証する

## Background

schedule_taskのrecurrenceがAgentへ渡っていない可能性を確認するため、
実際のOllama request bodyを捕捉するtestを追加する。
また、Tool入力不正時のfield-level detailを要件化する。

## Scope

- fake Ollama fetchでbindTools後のrequest toolsを検証
- recurrenceのfrequency/weekdays/timeZone schemaを確認
- 不正recurrenceでfield detailが返るtest
- schedule_task説明へrecurrence例を追加
- FR-33へvalidation detail要件を追加

## Acceptance criteria

- [x] LLMへ渡るrecurrence schemaをtestで確認できる。
- [x] 不正入力のvalidation detailを確認できる。
- [x] 全testが通る。
