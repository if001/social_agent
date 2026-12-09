---
created_at: 2026-12-09
status: done
type: change
plan: []
requirements: [FR-25]
requires: agent
---

# 225 不要になったconcern-lifecycle skillを削除する

## Background

concern-lifecycle skillはidleにだけ割り当てられていたが、
idleはcurrentConcernを直接受け取り、Concernの作成・終了をしない。
Concernの判断・遷移はReflectionとConcernLifecycleが担うため、共通skillは不要。

## Scope

- concern-lifecycle skillを削除
- Event skill routeから削除
- concern-dueの参照を自己完結へ変更
- 関連test更新

## Acceptance criteria

- [x] AC-225-1: concern-lifecycle skillがない。
- [x] AC-225-2: idle / concern-due / concern-formationのrouteに残らない。
- [x] AC-225-3: concern-dueがskillなしで判断基準を持つ。
- [x] AC-225-4: 関連testが通る。
