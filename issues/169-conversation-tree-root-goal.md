---
created_at: 2026-12-03
status: done
type: fix
plan: []
requirements: [NFR-12]
requires: agent
---

# 169 Conversation Tree の root Goal を非表示にする

元計画：なし（2026-12-03 の Conversation Tree 表示）

## Background

root メッセージの上部に Goal が表示されていた。
Goal は返信メッセージ側に紐づくため、root には表示しない。
また Goal はメッセージ本文の下へ置く。

## Scope

- root の Goal を非表示
- 返信メッセージの Goal は本文の下に表示
- 親と同じ Goal は繰り返さない
- 回帰 test を追加

## Acceptance criteria

- [x] AC-169-1: root の上に Goal が出ない。
- [x] AC-169-2: 返信の Goal は本文の下に出る。
- [x] AC-169-3: test / tsc が通る。
