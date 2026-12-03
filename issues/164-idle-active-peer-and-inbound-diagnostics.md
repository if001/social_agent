---
created_at: 2026-12-03
status: created
type: fix
plan: []
requirements: [FR-125, FR-126, NFR-12]
requires: human
---

# 164 idle の active peer と peer 受信ログを修正する

元計画：なし（2026-12-03 の shiro idle / aka peer 投稿調査）

## Background

- shiro の idle が、aka との active Conversation があるのに initiate を選び、
  `An active conversation with this peer already exists` で失敗した
- aka の共有チャンネル投稿が shiro に Event として現れない
- DiscordAdapter は peer 投稿の拒否理由を log に出さない

## Scope

- IdleConversationGate に渡す peer から active Conversation の相手を除外
- Postgres persistence に active peer 取得を追加
- DiscordAdapter に peer message seen / rejected log を追加
- 回帰 test を追加

## Out of scope

- observed 投稿の commit で既存 Conversation を再利用する変更
- Discord Gateway の再接続制御

## Acceptance criteria

- [x] AC-164-1: active peer は idle initiate 候補から除外される。
- [x] AC-164-2: peer message の受信・拒否理由が log に出る。
- [x] AC-164-3: test / tsc が通る。
