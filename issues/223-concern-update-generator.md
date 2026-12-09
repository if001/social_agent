---
created_at: 2026-12-09
status: done
type: change
plan: []
requirements: [FR-25, FR-41]
requires: agent
---

# 223 Concern更新を方針入力とLifecycle生成へ分離する

## Background

ReflectionがcurrentFocusと更新後focus/motiveKindsを直接出力していた。
active Concernは一件なので対象はRuntimeが束縛し、Reflectionは更新方針だけを出し、
ConcernLifecycle.updateがLLM Generatorで具体化する。

## Scope

- ConcernReflectorOutputSchemaをupdate intent + reasonへ変更
- currentFocus/focus/motiveKindsをReflection出力から削除
- ConcernUpdateGeneratorとOllama実装を追加
- ConcernLifecycle.update / generateUpdateを追加
- Reflection commitからGeneratorを呼ぶ
- skill / tests更新

## Acceptance criteria

- [x] AC-223-1: Reflectionは更新方針だけを返す。
- [x] AC-223-2: Lifecycleがfocus/motiveKindsを生成する。
- [x] AC-223-3: closeReasonはdeactivateで維持する。
- [x] AC-223-4: 関連testが通る。
