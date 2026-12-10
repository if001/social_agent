---
created_at: 2026-12-10
status: done
type: change
plan: []
requirements: [FR-52]
requires: agent
---

# 258 G3結果でno-external-actionと追加発話を選べるようにする

## Background

コンセプトではprediction-g3-resultは再判断Eventであり、
追加発話、記憶更新、何もしないを選べる。
現在はrespond中心で、G3結果でも必ず発話していた。

## Scope

- prediction-g3-resultだけno-external-actionを許可
- response skillへ追加発話の種類とno-external条件を追加
- prediction-g3-result skillを更新
- output schema descriptionを更新

## Deferred

- 元の応答へのreplyTo/thread配送
- 応答前G3
- G3結果からの追加内部Task
- 古い訂正の抑制

## Acceptance criteria

- [x] AC-258-1: G3結果でno-external-actionを選べる。
- [x] AC-258-2: 訂正以外の追加発話を定義する。
- [x] AC-258-3: 全testが通る。
