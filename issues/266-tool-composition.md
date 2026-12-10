---
created_at: 2026-12-10
status: done
type: change
plan: []
requirements: [FR-33]
requires: agent
---

# 266 Toolを組み合わせて確認・実行する方針へ変更

## Background

Agent CoreのTool方針が「入力だけで答えられるなら使わない」
「本文を変えるToolだけ使う」となっており、小さなToolを組み合わせる設計と合わなかった。
Scheduled Taskでも作成前後の一覧確認が行われていなかった。

## Scope

- Tool方針を、必要な確認・検証・実行に十分使い組み合わせる方針へ変更
- 状態確認のための再取得を許容
- Scheduled Taskの作成・変更・取消前後にscheduled_task_listを必須化

## Acceptance criteria

- [x] Agentが複数Toolの組み合わせを選べる。
- [x] Scheduled Taskの作成前後に一覧確認する。
- [x] 全testが通る。
