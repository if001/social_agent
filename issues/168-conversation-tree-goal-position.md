---
created_at: 2026-12-03
status: done
type: fix
plan: []
requirements: [NFR-12]
requires: agent
---

# 168 Conversation Tree の Goal をメッセージ位置へ移動する

元計画：なし（2026-12-03 の Conversation Tree 表示）

## Background

Conversation Tree の root 上部に Goal が集約して表示されていた。
Goal は各メッセージの Conversation に紐づくため、root にまとめず、
Goal が現れる・変わるメッセージの位置に表示する。

## Scope

- root 集約の Goal 表示を削除
- 各メッセージの records から Goal を取得
- 親メッセージと同じ Goal の場合は繰り返さない
- Goal が変わったメッセージの上部に表示

## Acceptance criteria

- [x] AC-168-1: root 上部の集約 Goal がない。
- [x] AC-168-2: Goal が設定されたメッセージの位置に表示される。
- [x] AC-168-3: test / tsc が通る。
