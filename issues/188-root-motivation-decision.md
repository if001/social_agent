---
created_at: 2026-12-05
status: created
type: design
plan: []
requirements: [FR-128, FR-129, FR-130]
requires: human
---

# 188 RootMotivation / 長期的な問いの扱いを決める

## Background

`docs/note/2026-12-05-ghost-emergence-design.md` は
RootMotivation と長期的な問いを Reflection / Concern 作成の入力に置くが、
要件・設計・実装・test に存在しない。
SelfChange の `relatedConcern` も設計メモだけにある。

## Decision needed

- RootMotivation を要件・設計・実装へ追加するか
- 設計メモから削除するか
- `relatedConcern` を SelfChange schema に追加するか

## Acceptance criteria

- [ ] AC-188-1: 一次ドキュメントと設計メモのどちらを正とするか決まっている。
- [ ] AC-188-2: 決定が FR / design / implementation のいずれかへ反映されている。
