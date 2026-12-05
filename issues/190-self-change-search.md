---
created_at: 2026-12-06
status: done
type: change
plan: []
requirements: [FR-129]
requires: agent
---

# 190 SelfChange を検索できるようにする

## Background

`self_changes` に embedding 列を追加したが、検索経路がない。
Agent Core / Concern の最新参照に加え、過去の自己変化を検索できるようにする。

## Scope

- SelfChange commit 時に embedding を生成
- `PostgresReflectionRepository.searchSelfChanges` を追加
- embedding がない場合は lexical fallback
- Integration test

## Out of scope

- 専用のモデル向け Tool 追加
- 検索結果を Agent Core の常時 Context に自動注入すること

## 実装メモ（完了）

- `searchSelfChanges` を追加した。
- embedding 未設定時の lexical fallback を持つ。
- レビュー: `docs/work/reviews/2026-12-05-issue-190.md`。

## Acceptance criteria

- [x] AC-190-1: 類似する SelfChange を検索できる。
- [x] AC-190-2: embedding 未設定でも lexical 検索できる。
- [x] AC-190-3: 既存の最新 SelfChange 参照が壊れない。
