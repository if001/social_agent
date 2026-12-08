---
created_at: 2026-12-08
status: done
type: change
plan: []
requirements: [FR-91]
requires: agent
---

# 212 自分宛でないpeer投稿へのAgent Coreの振る舞いを定義する

## Background

social-message skill は、自分宛でない投稿へ「会話に入る場合は接続する」
とだけ書いており、respond / no-external-action の判断が未定義だった。
返答義務、横取り、代行、参加条件を手続き化する。

## Scope

- 自分宛でないpeer投稿の原則を no-external-action とする
- respondしてよい条件を限定する
- 横取り・代行・礼儀だけの返答を禁止する
- 参加時の接続方法と迷った場合のfallbackを追加

## Acceptance criteria

- [x] AC-212-1: 自分宛でない投稿の既定Actionがno-external-action。
- [x] AC-212-2: respond条件が具体的。
- [x] AC-212-3: 横取り・代行を禁止。
- [x] AC-212-4: 関連testが通る。
