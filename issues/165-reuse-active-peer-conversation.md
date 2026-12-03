---
created_at: 2026-12-03
status: done
type: fix
plan: []
requirements: [FR-125, FR-126]
requires: human
---

# 165 peer reply を既存 active Conversation へ接続する

元計画：なし（2026-12-03 の shiro peer reply 調査）

## Background

shiro の Agent Core は応答を完了したが、Event が commit されなかった。
shiro の outbound 親メッセージに `conversation_id` がなく、
aka からの reply が既存 Conversation に接続できず、
新しい Conversation を作ろうとして one-active 制約に衝突していた。

## Scope

- message-received の peer 投稿で、同じ counterpart の active Conversation がある場合は再利用
- observed だけでなく direct reply も対象
- 既存 Conversation の goal / mode / id を使う
- 新規 Conversation は作らない
- 回帰 test を追加

## Acceptance criteria

- [x] AC-165-1: active peer Conversation がある direct reply が commit できる。
- [x] AC-165-2: 新規 Conversation row を作らない。
- [x] AC-165-3: integration test / tsc / lint が通る。
