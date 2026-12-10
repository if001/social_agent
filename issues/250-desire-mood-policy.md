---
created_at: 2026-12-10
status: done
type: change
plan: []
requirements: [FR-43]
requires: agent
---

# 250 Desire SelectorのMood方針を具体化する

## Background

Desire Selector promptに「Moodを背景に決める」とだけあり、
Moodがintention候補へどう影響するか不明確だった。

## Scope

- Event/Concern/Goal/Self/Relationship確認後にMoodを使う手順を明記
- boredom/curiosity/anxiety/vigilance/anger/sadness/joy/pride/relief/低エネルギー別の方針を追加
- Moodだけでfocus/intentionを決めない制約を追加

## Acceptance criteria

- [x] AC-250-1: Moodが候補の重みとして定義される。
- [x] AC-250-2: Mood別のintention方針がある。
- [x] AC-250-3: 全testが通る。
