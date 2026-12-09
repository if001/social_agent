---
created_at: 2026-12-09
status: done
type: change
plan: []
requirements: [FR-41]
requires: agent
---

# 221 Targeted Reflection の公開APIをindexへ追加する

## Background

旧Reflection APIを削除したため、外部利用者がTargeted Reflectionへ移行できるよう
公開exportを整備する。

## Scope

- TargetedReflectionを公開
- Target別schema / typeを公開
- TargetStructuredReflectionModel / targetedReflectionSystemPromptを公開
- public API test

## Acceptance criteria

- [x] AC-221-1: TargetedReflectionがimportできる。
- [x] AC-221-2: Target別schemaとpromptがimportできる。
- [x] AC-221-3: 旧Reflection exportがない。
