---
created_at: 2026-12-08
status: done
type: change
plan: []
requirements: [FR-94, FR-125]
requires: agent
---

# 204 Conversation を thread 単位で再利用する

## Background

Conversation の同一性が correlation 単位のため、
同じ peer / thread の複数メッセージから別 Conversation が作られ、
会話ツリーが不自然に分岐する。

## Scope

- conversations.thread_key を追加
- 同一 agent / counterpart / thread の active Conversation を再利用
- observed / peer direct の activeConversation 検索に thread を追加
- 新規 Conversation には thread_key を保存
- migration / test

## Acceptance criteria

- [x] AC-204-1: 同じ peer / thread で2つ目の Conversation を作らない。
- [x] AC-204-2: 別 channel / thread では別 Conversation を許す。
- [x] AC-204-3: 既存 Conversation の next/activity が更新される。
