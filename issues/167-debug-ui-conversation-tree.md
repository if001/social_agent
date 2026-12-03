---
created_at: 2026-12-03
status: done
type: fix
plan: []
requirements: [NFR-12]
requires: agent
---

# 167 Debug UI Conversation Tree の最新表示・goal・ページングを修正する

元計画：なし（2026-12-03 の Conversation Tree 表示不具合）

## Background

- Debug UI の Conversation Tree に最新の peer 会話が出ない
- Conversation Tree と Conversation 一覧が分離しており、Goal が分かりにくい
- active が peer 上限を超えて見える

## Cause

- Conversation Tree の最終 `LIMIT 500` に order がなく、最新メッセージが落ちていた
- active は human 会話も含む total で、peer 上限とは別だった

## Scope

- Conversation Tree の message 取得を最新順にする
- Tree に両側の Goal を表示する
- Conversation 一覧を Tree に統合する
- Tree を10スレッドごとにページングする
- active / active peer / active human を分けて表示する
- 回帰 test を追加

## Acceptance criteria

- [x] AC-167-1: 最新の Conversation が Tree に出る。
- [x] AC-167-2: Tree に両側の Goal が出る。
- [x] AC-167-3: Tree をページングできる。
- [x] AC-167-4: active peer と active human を分けて表示する。
- [x] AC-167-5: test / tsc が通る。
