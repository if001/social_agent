---
created_at: 2026-12-09
status: done
type: change
plan: []
requirements: [FR-8, FR-122]
requires: agent
---

# 218 Concern生成schemaとpromptを観測可能な契約へ整理する

## Background

ConcernCandidateSchemaのreason/evidenceMemoryIdsにdescriptionがなく、
evidenceMemoryIdsはLLM入力に存在しないMemory IDを要求していた。
またpromptが入力fieldを説明せず、宣言的な手順が多かった。

## Scope

- focus/motiveKindsの既存description変更を維持
- reason/policyのdescriptionを追加
- evidenceMemoryIdsをLLM出力から削除
- promptに入力fieldの意味と作成手順を追加
- lifecycle promptをReflection用の手続きへ整理
- tests/docs更新

## Acceptance criteria

- [x] AC-218-1: 出力fieldの意味がschema descriptionにある。
- [x] AC-218-2: LLMが知り得ないMemory IDを要求しない。
- [x] AC-218-3: promptが入力を説明し、手順型である。
- [x] AC-218-4: unit/integration testが通る。
