---
created_at: 2026-12-10
status: done
type: change
plan: []
requirements: [FR-13]
requires: agent
---

# 251 Agent CoreからlastFeelingを削除しMood取得の用途を限定する

## Background

lastFeelingはAgent Coreで明確な用途がなく、Moodと二重になっていた。
MoodはDesire Selectorで使う。Agent Coreがself_getのmoodを使う場合は、
現在の情緒を言葉で説明する場合だけとする。

## Scope

- AgentCorePromptViewからrecentView.lastFeelingを削除
- system prompt/desktop viewのlastFeeling参照を削除
- response skillへMood取得の用途を限定して記載
- Debug UIのlastFeeling表示を削除

## Acceptance criteria

- [x] AC-251-1: Agent Core promptにlastFeelingがない。
- [x] AC-251-2: MoodはDesire Selectorで使う。
- [x] AC-251-3: self_get Moodは情緒説明だけに使う。
- [x] AC-251-4: 全testが通る。
