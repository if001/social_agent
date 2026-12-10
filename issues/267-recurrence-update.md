---
created_at: 2026-12-10
status: done
type: change
plan: []
requirements: [FR-40]
requires: agent
---

# 267 scheduled_task_updateで繰り返し設定を変更する

## Background

recurrenceは作成時だけ指定でき、既存Taskを繰り返しへ変更できなかった。

## Scope

- UpdateSchemaへrecurrenceを追加
- 繰り返しへ変更時、executeAt省略なら次回occurrenceを計算
- recurrence=nullで一度だけへ戻す（executeAt必須）
- repository updateへrecurrenceを追加
- unit testを追加

## Acceptance criteria

- [x] 既存Taskを日次/曜日繰り返しへ変更できる。
- [x] 繰り返しを解除できる。
- [x] 全testが通る。
