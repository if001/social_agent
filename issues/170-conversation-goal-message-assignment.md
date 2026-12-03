---
created_at: 2026-12-03
status: done
type: fix
plan: []
requirements: [FR-125, FR-126, NFR-12]
requires: human
---

# 170 Conversation Goal を返信メッセージへ正しく紐づける

元計画：なし（2026-12-03 の Goal 表示不具合）

## Background

Debug UI で root に Goal が出て、返信1・返信2に出ていなかった。
原因は Debug UI の非表示ではなく、Goal の参照元が誤っていた。

- Conversation の現在 Goal を全メッセージへ結合していた
- 各 Event の Goal Composition と返信メッセージが対応していなかった
- active Conversation があるのに Agent Core 前に接続せず、
  毎 Event 新しい Goal を compose していた

## Scope

- Goal は outbound message の run event に対応する Goal Composition から取得
- inbound の root には Goal を出さない
- Agent Core 前に active peer Conversation を接続し、Goal を再 compose しない
- Debug UI は取得できた Goal をそのまま表示
- 回帰 test を追加

## Acceptance criteria

- [x] AC-170-1: root の inbound に Goal が出ない。
- [x] AC-170-2: 返信1・返信2に対応する Goal が出る。
- [x] AC-170-3: active Conversation 継続時に Goal を再 compose しない。
- [x] AC-170-4: test / tsc が通る。
