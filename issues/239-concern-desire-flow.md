---
created_at: 2026-12-10
status: done
type: change
plan: []
requirements: [FR-43]
requires: agent
---

# 239 Concern→Desire→Tool/Action→Concernの情報流を整合させる

## Background

Desire Selector導入後もAgent Core promptがDesireを決める記述を残していた。
またSelectorがskillを参照するだけでintention方針を持たず、Concern・履歴・
Relationshipの受け渡しも確認が必要だった。

## Scope

- Agent Core promptをDesire入力・Action出力へ修正
- Desire Selectorへintention方針を直接渡す
- Selector payloadからIDを除き、Concern/Histories/Relationship/Goalを渡す

## Acceptance criteria

- [x] AC-239-1: Agent CoreはDesireを再決定しない。
- [x] AC-239-2: Selectorがintention方針を持つ。
- [x] AC-239-3: Concern→Desire→Action→Concernの入力が揃う。
