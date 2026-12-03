---
created_at: 2026-12-03
status: done
type: fix
plan: []
requirements: [NFR-12]
requires: agent
---

# 166 Debug UI Conversations の overview 取得順を修正する

元計画：なし（2026-12-03 の Conversations 表示不具合）

## Background

Debug UI の Conversations が

- 総数 14
- active / completed / abandoned がすべて 0
- 一覧がすべて `—`
- Idle Gate が日時だけ

になっていた。

## Cause

`getOverview` の `Promise.all` の query 順と destructuring の順がずれていた。

実際には、

- `conversations` に Idle Gate 判断
- `conversationMessages` に Conversation 一覧
- `conversationRouteDecisions` に Conversation message

が入っていた。

## Scope

- destructuring を query 順に修正
- Idle Conversation Gate は最新5件のみ表示
- 回帰 test を追加

## Acceptance criteria

- [x] AC-166-1: Conversations に正しい Goal / status / counterpart が出る。
- [x] AC-166-2: Idle Gate に decision / peer / reason が出る。
- [x] AC-166-3: Idle Gate は最新5件。
- [x] AC-166-4: test / tsc が通る。
