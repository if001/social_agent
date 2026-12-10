---
created_at: 2026-12-11
status: done
type: change
plan: []
requirements: [FR-8, FR-43, FR-94]
requires: agent
---

# 269 Goal・mode・motiveKind・Desire.intentionの責務を整理する

## Background

modeをGoalから導出する案では、Goalの目的とmodeの方向を分ける設計意図を壊す。
motiveKindも「残る理由」ではなく、focusへ向ける関心の方向として定義する必要がある。

## Scope

- RequirementsへGoal/mode/motiveKind/focus/intentionの責務を追加
- 実装設計へ同じ責務表を追加
- Desire Selectorへmode別intention候補と合成順序を追加
- modeとmotiveKindの二重加点を禁止

## Acceptance criteria

- [x] Goalとmodeを別次元として定義する。
- [x] motiveKindをfocusへの方向として定義する。
- [x] mode別のintention候補をSelectorへ追加する。
- [x] 全testが通る。
