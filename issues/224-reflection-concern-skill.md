---
created_at: 2026-12-09
status: done
type: change
plan: []
requirements: [FR-25]
requires: agent
---

# 224 reflection-concern skillを判断手続きへ整理する

## Background

reflection-concern skillに旧contract、重複、内部実装の説明が残っていた。
Reflection Concern LLMが実行時に判断する内容だけへ書き直す。

## Scope

- skillを入力・keep/update/deactivate・禁止へ整理
- focus/motiveKindsを生成しないことを明記
- system promptのconcern boundaryを短い不変条件へ整理
- 空配列表現をtarget schemaに合わせる
- 関連test更新

## Acceptance criteria

- [x] AC-224-1: 旧contract・重複がない。
- [x] AC-224-2: keep/update/deactivateの条件が明確。
- [x] AC-224-3: focus/motiveKindsを生成しない。
- [x] AC-224-4: 関連testが通る。
