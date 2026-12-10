---
created_at: 2026-12-10
status: done
type: change
plan: []
requirements: [FR-40]
requires: agent
---

# 265 recurrenceをAgentのTool説明・一覧表示へ反映する

## Background

recurrence入力は追加されたが、schedule_taskの説明は「一度だけ」のままで、
scheduled_task_listのモデル向け表示にもrecurrenceが出ていなかった。

## Scope

- schedule_task descriptionへ日次/曜日繰り返しを明記
- scheduled_task_listのmodelViewへ次回時刻と繰り返しを表示
- scheduled-task skillへ一覧確認を追加

## Acceptance criteria

- [x] Agentがrecurrenceを繰り返し予約と理解できる。
- [x] 一覧で一度だけ/日次/曜日繰り返しを確認できる。
- [x] 全testが通る。
