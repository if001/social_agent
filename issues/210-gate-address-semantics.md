---
created_at: 2026-12-08
status: done
type: change
plan: []
requirements: [FR-91]
requires: agent
---

# 210 Observation Gate の宛先フィールドの意味と判定順を明示する

## Background

addressedTo / replyTo をpayloadへ追加したが、値の意味、
replyTo.speakerName と replyTo.addressedTo の違い、
自分宛判定の優先順位がpromptに不足していた。

## Scope

- addressedToのenum意味をpromptへ追加
- replyToの親投稿話者・宛先の意味を追加
- 自分宛判定の優先順位を追加
- unknownを本文から推測しない
- Requirements / overview / test 更新

## Acceptance criteria

- [x] AC-210-1: addressedToの値を説明する。
- [x] AC-210-2: replyToの2 fieldを区別する。
- [x] AC-210-3: 自分宛判定の優先順位を明記する。
- [x] AC-210-4: 関連testが通る。
