---
created_at: 2026-12-10
status: done
type: change
plan: []
requirements: [FR-40]
requires: agent
---

# 264 Scheduled Taskの日次・曜日繰り返し

## Background

Scheduled Taskは一度だけの実行だった。
日次、または指定曜日の時刻に繰り返す予約を追加する。

## Scope

- recurrence schema（daily / weekly / time / weekdays / timeZone）
- schedule_taskへrecurrenceを追加
- 次回実行時刻の計算
- 実行完了時に次回へ再スケジュール
- recurrence保存用DB migration

## Acceptance criteria

- [x] daily / weeklyを指定できる。
- [x] 完了後に次回時刻へ更新される。
- [x] recurrenceがDBへ保存される。
- [x] unit testが通る。
