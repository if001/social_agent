---
created_at: 2026-12-09
status: done
type: change
plan: []
requirements: [FR-25, FR-41]
requires: agent
---

# 222 ConcernReflectorOutputSchema を単一concernChangeへ変更する

## Background

active Concernは一件だけであり、Reflectionの変更も最大1件なので、
concernChanges配列は不要だった。単一のoptional concernChangeへ変更する。

## Scope

- concernChanges配列をconcernChange optional objectへ変更
- update / deactivateをdiscriminated unionで表現
- closeReasonを維持
- reflection-concern skill / repair prompt / commit / testsを更新

## Acceptance criteria

- [x] AC-222-1: concernChangeは0または1件。
- [x] AC-222-2: 変更なしは省略。
- [x] AC-222-3: update / deactivateが型で分かれる。
- [x] AC-222-4: 関連testが通る。
