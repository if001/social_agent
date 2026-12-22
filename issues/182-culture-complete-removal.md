---
created_at: 2026-12-05
status: done
type: change
plan: []
requirements: [FR-128, FR-129, FR-130]
requires: agent
---

# 182 Culture 層を完全削除する

元計画：なし（`docs/work/notes/2026-12-05-ghost-emergence-design.md`）

## Background

Culture は runtime のモデル入力から外れたが、config / code / DB / test に残っていた。
ユーザー承認により、Culture 層を完全削除する。

## Scope

- `config/culture` を削除
- Culture 関連の application / config / operations / scripts を削除
- `CultureFile` / `CultureModelView` / `cultureStance` schema を削除
- `agent_states.culture_stance` を drop migration で削除
- Debug UI の cultureStance 参照を削除
- Memory write の culture seed 例外を削除
- Culture 関連 test を削除
- package script `db:migrate:culture` を削除

## Out of scope

- AgentSubstrate の静的プロファイル config 化
- 過去の docs/work 履歴の書き換え

## Acceptance criteria

- [x] AC-182-1: config / code / test に Culture 参照が残っていない。
- [x] AC-182-2: `agent_states.culture_stance` を drop する migration がある。
- [x] AC-182-3: 既存 test / tsc が通る。

## Tests

- FR-128: Culture なしの system prompt / test。
- FR-129: Culture なしの SelfChange。
- FR-130: Culture なしの substrate / Concern。
