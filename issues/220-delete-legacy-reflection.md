---
created_at: 2026-12-09
status: done
type: change
plan: []
requirements: [FR-41, FR-60]
requires: agent
---

# 220 旧Reflection経路を削除しTargeted Reflectionへ統合する

## Background

旧来の一括Reflection（Reflection / StructuredReflectionModel / OllamaReflectionModel /
ReflectionOutputSchema / reflectionSystemPrompt）が残っており、
本番Targeted Reflectionとprompt・schema・テストが二重化していた。
Concern lifecycle方針をTargeted側へ移し、旧経路を完全削除する。

## Scope

- Concern lifecycle方針を reflection-concern skill / targeted promptへ移行
- ConcernReflectorOutputSchemaのdeactivateにcloseReasonを追加
- 旧Reflection class / model / prompt / schema / tests / exportsを削除
- PostgresReflectionRepositoryから旧commit/failを削除
- 旧concern-lifecycle-promptを削除

## Acceptance criteria

- [x] AC-220-1: 旧Reflection経路のコードとexportがない。
- [x] AC-220-2: Concern lifecycle方針がTargeted側にある。
- [x] AC-220-3: deactivateのcloseReasonが永続化へ渡る。
- [x] AC-220-4: 関連testが通る。
