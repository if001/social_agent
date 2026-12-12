---
created_at: 2026-12-12
status: done
type: fix
plan: []
requirements: [FR-94, FR-125]
requires: agent
---

# 286 abandoned/completed Conversationへの返信で新規会話を開始しない

## Background

turn_limitでabandonedになったConversationへの返信が、
activeConversation検索で見つからず、新しいConversationとして開始されていた。

## Scope

- replyContext.referencedMessageIdからConversationを状態込みで解決
- completed/abandonedなら新規Conversationを開始せず応答しない
- activeなら保存済みGoal/modeを利用
- system testを追加

## Acceptance criteria

- [x] abandonedへの返信でAgent Coreを実行しない。
- [x] 新規Conversationを作らない。
- [x] Outboxを作らない。
- [x] testが通る。
