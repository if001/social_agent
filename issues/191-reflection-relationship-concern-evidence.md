---
created_at: 2026-12-06
status: done
type: change
plan: []
requirements: [FR-129]
requires: agent
---

# 191 Reflection の relationship / concern 変更を SelfChange 証拠へつなぐ

## Background

Reflection の relationship / concern 更新は state_changes を書かず、
refresh も self しか差分検出しない。
そのため Reflection 自身の relationship / concern 変更だけでは
SelfChange が起動しない。また self_change_records の
relationship / concern 明細が target と operation だけになっている。

## Scope

- refresh で relationship / concern の差分を検出
- 検出時に stateChanges へ semantic な変更を追加
- commitSelfChangeTarget で relationship / concern の
  before / after / subjectId / concernId / sourceStateChangeId を保存
- stateChanges の id を内部証拠として利用
- Integration test

## 実装メモ（完了）

- refresh の差分検出を self / relationships / concerns に拡張した。
- records に before / after / subject / concern / source を追加した。
- レビュー: `docs/work/reviews/2026-12-05-issue-191.md`。

## Acceptance criteria

- [x] AC-191-1: Reflection の relationship 変更だけで SelfChange が起動する。
- [x] AC-191-2: Reflection の concern 変更だけで SelfChange が起動する。
- [x] AC-191-3: relationship の before / after / subjectId が記録される。
- [x] AC-191-4: concern の before / after / concernId が記録される。
