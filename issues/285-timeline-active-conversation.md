---
created_at: 2026-12-12
status: done
type: change
plan: []
requirements: [NFR-12]
requires: agent
---

# 285 Debug UIのTimeline/Conversationにactive状態を表示する

## Background

Conversation TreeノードはconversationStatusを受け取っていたが表示していなかった。
TimelineのEvent行にも所属Conversationの状態がなかった。

## Scope

- EventListItemへconversationStatus/Goalを追加
- TimelineのEvent行へConversationバッジを追加
- Conversation Treeノードへactive/completed/abandonedバッジを追加
- testを更新

## Acceptance criteria

- [x] Timelineでactive Conversationが分かる。
- [x] Conversation Treeでactiveが分かる。
- [x] testが通る。
