---
created_at: 2026-12-06
status: done
type: change
plan: []
requirements: [FR-129]
requires: agent
---

# 192 Reflection 入力に最近の SelfChange を追加する

## Background

設計メモは Reflection の入力に「最近の SelfChange」を挙げるが、
`ReflectionInput` に存在しない。前回の自己変化との継続・断絶を
SelfChange 生成時に参照できるようにする。

## Scope

- `ReflectionInput` に `recentSelfChange` を追加
- load / refresh で最新 `self_changes` を取得
- self-change target のモデル入力に渡す
- prompt で反復を避ける
- Integration test

## 実装メモ（完了）

- `recentSelfChange` を Reflection 入力に追加した。
- レビュー: `docs/work/reviews/2026-12-05-issue-192.md`。

## Acceptance criteria

- [x] AC-192-1: Reflection 入力に最新 SelfChange が入る。
- [x] AC-192-2: self-change target のモデル入力に渡る。
- [x] AC-192-3: 既存 test が通る。
