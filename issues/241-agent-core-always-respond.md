---
created_at: 2026-12-10
status: done
type: change
plan: []
requirements: [FR-13]
requires: agent
---

# 241 Agent Coreをrespond中心の手続きへ整理する

## Background

Agentの最終行動は発話が基本であり、no-external-actionをモデルが選ぶ余地を残さない。
Agent Coreの入力をEvent・Desire/Policy・Concern・Goal・histories・制約に整理し、
Tool chainは本文を変える場合だけ最小限使う。

## Scope

- system promptのActionをrespond中心へ変更
- no-external-actionの選択指示を削除
- idle/social/g3 skillのno-external選択をrespondへ変更
- Desire/Policy/Concern/入力の優先順位を手続き化

## Acceptance criteria

- [x] AC-241-1: Agent Coreはrespondを基本とする。
- [x] AC-241-2: no-external-actionの選択指示がAgent Core skillに残らない。
- [x] AC-241-3: Desire/PolicyとConcernの関係が手続きに含まれる。
- [x] AC-241-4: 全unit testが通る。
