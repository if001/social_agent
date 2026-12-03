---
created_at: 2026-12-03
status: done
type: fix
plan: []
requirements: [NFR-12]
requires: agent
---

# 161 Debug UI の Mood / Tool 表示を修正する

元計画：なし（2026-12-03 の Debug UI 表示確認）

## Background

- State の Self / State カードで Mood が「なし」になる
- Event 詳細の 3-1 Tool 実行で Tool 名が「—」になる

## Cause

- `agent_states` の旧 `mood` text 列を読んでいた。実際の Mood は `mood_vector`
- Tool 実行 query は `tool` 列を返していたが、画面は `name` を参照していた

## Scope

- `mood_vector AS mood` を読む
- Tool 実行 query を `tool AS "name"` にする
- 画面側は `name` がない場合 `tool` へ fallback
- 回帰 test を追加

## Acceptance criteria

- [x] AC-161-1: State の Mood が `mood_vector` から表示される。
- [x] AC-161-2: Tool 実行カードに Tool 名が表示される。
- [x] AC-161-3: test / tsc が通る。
