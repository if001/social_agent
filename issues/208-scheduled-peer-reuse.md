---
created_at: 2026-12-08
status: done
type: bug
plan: []
requirements: [FR-40, FR-125]
requires: agent
---

# 208 scheduled-task が既存peer Conversationを再利用できない

## Background

scheduled-task 実行時、既存のpeer active Conversation があると
`An active conversation with this peer already exists` で失敗していた。
同一peer/threadの既存Conversationを再利用する。

## Scope

- scheduled-task / non-message Event でも同一peer/threadのactive Conversationを再利用
- 回帰testを追加

## Acceptance criteria

- [x] AC-208-1: scheduled-taskで既存peer Conversationを再利用する。
- [x] AC-208-2: 2つ目のConversationを作らない。
- [x] AC-208-3: 既存のactive limit / turn limitを維持する。
