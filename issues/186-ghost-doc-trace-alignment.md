---
created_at: 2026-12-05
status: done
type: docs
plan: []
requirements: [FR-128, FR-129, FR-130]
requires: agent
---

# 186 ゴースト要件・TEST_STRATEGY・AC trace の整合

## Background

FR-130 が旧 substrate 定義のまま。
TEST_STRATEGY の FR-130 が実装と関係ない test を指し、
AC-34 / AC-35 / AC-36 を参照する test がない。

## Scope

- FR-130 を structured substrate / natural-language view に更新
- AC-36 の Culture 表現を現状に合わせる
- TEST_STRATEGY の test path を更新
- sub / self-change test 名に AC ID を追加
- 設計メモとの差分を分析レポートへ追記

## 実装メモ（完了）

- 要件・TEST_STRATEGY・AC trace を更新した。
- レビュー: `docs/work/reviews/2026-12-05-issue-186.md`。
- 未決の RootMotivation / self state_changes は Issue 187 / 188 に分離。

## Acceptance criteria

- [x] AC-186-1: FR-130 が実装した substrate と一致する。
- [x] AC-186-2: TEST_STRATEGY が実 test を指す。
- [x] AC-186-3: AC-34 / AC-35 / AC-36 の trace がある。
