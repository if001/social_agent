---
created_at: 2026-12-07
status: done
type: change
plan: []
requirements: [FR-26, FR-28]
requires: agent
---

# 198 Concern focus を自己完結した読みやすい対象にする

## Background

active Concern の focus がローカルな略語・入れ子・検証手順を含み、
初見では意味を再構成できない。
focus は関心対象、motiveKinds は関心の種類として分離する。

## Scope

- focus を最大160文字へ
- 初見で分かる1文、引用語の定義、入れ子回避を prompt へ追加
- 検証手順・日時・採点方法・Tool名を focus から除外
- focus と motiveKinds の責務を prompt / schema description に明記
- test 更新

## 実装メモ（完了）

- focus / motiveKinds の責務を schema と prompt で分離した。
- レビュー: `docs/work/reviews/2026-12-05-issue-198.md`。

## Acceptance criteria

- [x] AC-198-1: focus は160文字以下。
- [x] AC-198-2: prompt が自己完結・略語禁止・手順分離を指示する。
- [x] AC-198-3: motiveKinds が関心の種類であることを明記する。
- [x] AC-198-4: 既存 test が通る。
