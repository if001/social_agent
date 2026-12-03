---
created_at: 2026-12-03
status: done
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
- observed 投稿が active Conversation と衝突する場合は、新規 Conversation を作らず Event を commit
- 回帰 test を追加

## Out of scope

- Discord Gateway の再接続制御

## 実装メモ（完了）

- idle の initiate 候補から active peer を除外した。
- peer の受信・拒否理由を log に追加した。
- observed 投稿の active Conversation 衝突で Event を失わないようにした。
- レビュー: `docs/work/reviews/2026-12-03-issue-164.md`。

## Acceptance criteria

- [x] AC-164-1: active peer は idle initiate 候補から除外される。
- [x] AC-164-2: peer message の受信・拒否理由が log に出る。
- [x] AC-164-3: observed 投稿が active Conversation と衝突しても Event を失わない。
- [x] AC-164-4: test / tsc が通る。
