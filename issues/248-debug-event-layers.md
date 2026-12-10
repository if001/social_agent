---
created_at: 2026-12-10
status: done
type: change
plan: []
requirements: [NFR-12]
requires: agent
---

# 248 Debug UI Event詳細をレイヤー表示へ更新する

## Background

Desire Selector導入とAgent Coreの最終出力装置化により、
Event詳細画面の表示順・入力表示が古くなっていた。
Desire Selector入力、Agent Core入力、Agent Core出力、後処理を分けて表示する。

## Scope

- Event詳細を5ステップへ変更
- Desire Selector入力と出力を表示
- Agent Core入力をdesire/desirePolicy中心に表示
- Agent Core出力をAction/Feelingへ変更
- debug-ui test更新

## Acceptance criteria

- [x] AC-248-1: Selector入力とAgent Core入力が分離される。
- [x] AC-248-2: Desire/PolicyとAgent Core入出力が表示される。
- [x] AC-248-3: 全unit testが通る。
