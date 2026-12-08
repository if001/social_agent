---
created_at: 2026-12-09
status: done
type: bug
plan: []
requirements: [FR-94, FR-125]
requires: agent
---

# 214 Conversation thread_key の永続化と古い分岐の抑止

## Background

thread_key を追加したが Event transaction の insert/update に含めておらず、
実際のConversationはunknownのままだった。
また既存のactive Conversationへのreplyは、より新しいactive Conversationが
あっても古い分岐を延長していた。

## Scope

- Event transactionでthread_keyを保存・更新
- peer reply時、同じpeer/threadの最新active Conversationを優先
- 古い分岐を延長しない回帰testを追加

## Acceptance criteria

- [x] AC-214-1: thread_keyがConversationへ保存される。
- [x] AC-214-2: 古いactive分岐ではなく最新activeを再利用する。
- [x] AC-214-3: 古いactive分岐をsupersededで終了する。
- [x] AC-214-4: 関連testが通る。
