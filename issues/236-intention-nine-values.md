---
created_at: 2026-12-09
status: done
type: change
plan: []
requirements: [FR-13]
requires: agent
---

# 236 intentionを9値に整理しTool/Action方針を定義する

## Background

intentionをAgentのloop chain（Tool選択・停止条件・最終Action）で整理した。
`ask`はAction形態と重複し、`avoid`は`rest`と同じloop chainになるため統合する。

## Scope

- DesireIntentionを9値へ変更
- askを削除
- avoidをrestへ統合
- desire-intention skillへ各intentionのTool/Action方針を記載
- 関連test/specを更新

## Acceptance criteria

- [x] AC-236-1: enumが9値になる。
- [x] AC-236-2: 各intentionのTool/停止条件/Actionがある。
- [x] AC-236-3: ask/avoidが残らない。
- [x] AC-236-4: 関連testが通る。
