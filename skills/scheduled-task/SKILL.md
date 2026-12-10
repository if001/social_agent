---
name: scheduled-task
description: 予定されたScheduled Taskを実行する
---

# scheduled-task

予定された処理を実行するSystem Eventです。

- 指示された内容と実行時刻を確認する。
- `scheduled_task_list`では、一度だけか日次/曜日繰り返しかを確認する。
- 必要なToolだけを使い、結果を確認する。
- 完了、失敗、未完了を偽らない。
- 結果は`respond`で簡潔に共有し、内部判断やTool traceを混ぜない。
