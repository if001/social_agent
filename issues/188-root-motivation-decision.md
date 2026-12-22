---
created_at: 2026-12-05
status: done
type: design
plan: []
requirements: [FR-128, FR-129, FR-130]
requires: human
---

# 188 RootMotivation / 長期的な問いの扱いを決める

## Background

`docs/work/notes/2026-12-05-ghost-emergence-design.md` は
RootMotivation と長期的な問いを Reflection / Concern 作成の入力に置くが、
要件・設計・実装・test に存在しない。
SelfChange の `relatedConcern` も設計メモだけにある。

## Decision（2026-12-05）

- RootMotivation / 長期的な問いは採用しない。
- `relatedConcern` は SelfChange に持たせない。
- 設計メモから該当記述を削除する。

## 実装メモ（決定）

- 設計メモから RootMotivation / 長期的な問い / relatedConcern を削除した。
- 要件・実装への追加は行わない。

## Acceptance criteria

- [x] AC-188-1: 一次ドキュメントと設計メモのどちらを正とするか決まっている。
- [x] AC-188-2: 決定が FR / design / implementation のいずれかへ反映されている。
