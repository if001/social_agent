---
created_at: 2026-12-09
status: done
type: change
plan: []
requirements: [FR-121, FR-123]
requires: agent
---

# 219 ConcernLifecycle に update と decision dispatcher を追加する

## Background

Concernの継続・具体化・終了の判断がReflectionやconcern-dueに分散していた。
ConcernLifecycleを操作の正本とし、判断は外の評価器に置く。
keepは何もせず、updateはfocus/motiveKindsを更新し、closeはdeactivateする。

## Scope

- ConcernLifecycleDecision / applyDecision を追加
- ConcernLifecycle.update を追加
- Repositoryにupdateを追加
- Postgres実装とintegration test
- keep/update/closeのunit test

## Acceptance criteria

- [x] AC-219-1: keepはno-op。
- [x] AC-219-2: updateはactive Concernを更新する。
- [x] AC-219-3: closeはdeactivateを使う。
- [x] AC-219-4: unit/integration testが通る。
