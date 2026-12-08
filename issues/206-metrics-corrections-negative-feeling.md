---
created_at: 2026-12-08
status: done
type: change
plan: []
requirements: [NFR-12]
requires: agent
---

# 206 Metrics の作成数・Relationship 更新・user/peer 分離を修正する

## Background

実データ確認で、Debug UI Metrics の以下が実態と一致しなかった。

- Concern の作成数が `created` だけを数え、`derived` を除外していた
- Relationship 更新が `state_changes` だけを見て、SelfChange record を見ていなかった
- Conversation の user-main と bot peer が `human` に混在していた

## Scope

- Concern 作成数を created + derived に修正
- Relationship 更新を self_change_records から集計
- Conversation を user-main / peer / other に分離
- active user-main / active peer を表示
- Docs / tests 更新

## Acceptance criteria

- [x] AC-206-1: created が lifecycle の作成・派生を反映する。
- [x] AC-206-2: Relationship 更新が SelfChange と一致する。
- [x] AC-206-3: user-main と peer を別々に表示する。
- [x] AC-206-4: 関連 test が通る。
