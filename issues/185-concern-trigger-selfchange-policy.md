---
created_at: 2026-12-05
status: done
type: change
plan: []
requirements: [FR-129, FR-130]
requires: agent
---

# 185 Concern 作成の trigger 別 SelfChange policy

## Background

設計メモでは `concern-formation` は SelfChange なし、
`concern-due` / `post-event` / `reflection` は SelfChange + substrate とする。
現状は全 trigger で最新 SelfChange を Context に注入している。

## Scope

- `concern-formation` では SelfChange を Context に含めない
- それ以外の trigger では直近 SelfChange を含める
- Integration test で両方を確認する

## 実装メモ（完了）

- trigger 分岐を repository の Context 構築に追加した。
- レビュー: `docs/work/reviews/2026-12-05-issue-185.md`。

## Acceptance criteria

- [x] AC-185-1: concern-formation の Context に selfChange がない。
- [x] AC-185-2: concern-due の Context に selfChange がある。
- [x] AC-185-3: 既存 Concern 作成 test が通る。
