---
created_at: 2026-12-10
status: done
type: change
plan: []
requirements: [FR-52]
requires: agent
---

# 260 G3結果から次のG1/G2予測へつなぐ

## Background

G3結果Eventの後も内部処理を継続できるコンセプトに対し、
PredictionLoopはdirectなmessage-receivedだけを対象にしていた。

## Scope

- prediction-g3-result EventでもG1/G2を実行
- G3結果後の予測から追加G3を再起動しない（無限ループ防止）
- system testを追加

## Deferred

- 応答前G3
- G3結果からの別種の内部Task
- 前回Agent応答メッセージそのものへのreplyTo

## Acceptance criteria

- [x] AC-260-1: G3結果後に予測が保存される。
- [x] AC-260-2: G3結果後の予測からG3を再起動しない。
- [x] AC-260-3: testが通る。
