---
created_at: 2026-12-10
status: done
type: change
plan: []
requirements: [FR-52]
requires: agent
---

# 261 G3結果を前回Agent応答へのreplyとして配送する

## Background

G3結果のreplyContextは元ユーザーEventのものだった。
訂正を前回Agent応答への返信として届けるため、
元RunのOutboxメッセージIDをG3結果へ引き継ぐ。

## Scope

- G3ResultSinkでsourceRunIdに対応するOutboxメッセージを取得
- replyContextへmessageId/channelIdを設定
- G3結果EventからOutbox配送へ接続

## Acceptance criteria

- [x] AC-261-1: 前回Agent応答のmessageIdを返信先にできる。
- [x] AC-261-2: 既存のG3 Event経路を維持する。
- [x] AC-261-3: 全testが通る。
