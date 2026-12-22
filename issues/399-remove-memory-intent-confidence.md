---
created_at: 2026-12-21
status: done
type: fix
plan: []
requirements: [FR-56, FR-57, FR-58]
requires: agent
---

# 399 MemoryIntentからconfidenceを削除する

起点: [不完全さ・曖昧さを低減する感情・自律サイクル](../docs/work/notes/2026-12-21-incompleteness-autonomy-emotion-cycle.md)

## Background

`MemoryIntent.confidence`は、新規Memory作成時に`low`をno-opにするためだけに使われている。Experience IntegrationとReflectionは常に`medium`を渡し、`high`と`medium`は同じ扱いになる。保存Memoryにはconfidenceがなく、検索・prompt・Reflection結果にも出ない。MemoryをAgentにとっての事実として扱う方針とも矛盾する。

## Dependencies

Issue 400、401とは独立。401のMemory履歴実装とは別に、先にconfidenceだけを削除する。

## Scope

- `MemoryIntentSchema`から`confidence`を削除する。
- `MemoryWriteService`の`low` no-op分岐を削除する。
- Experience Integration、Memory reconciliation、splitなどの生成箇所から`confidence`を削除する。
- `MemoryIntent`を受け取るEvent・test fixture・unit/integration testを更新する。
- FR-58など、MemoryIntentのconfidence導出・利用を記述したドキュメントを更新する。
- 保存Memoryの検索・prompt・Reflectionは変更しない。

## Out of scope

- person_modelのconfidence削除（Issue 400）。
- Memoryの履歴・検索の変更（Issue 401、403）。

## Implementation notes

- 書き込み可否は根拠Event、重複、再利用価値などの既存条件で扱う。
- DBのMemories tableにはconfidence列がないため、migrationは不要。
- 後方互換は不要。confidenceを返す旧fixtureは削除・更新する。

## Acceptance criteria

- [x] AC-1: MemoryIntent schemaと生成箇所にconfidenceがない。
- [x] AC-2: low-confidence no-op分岐が削除され、Memory作成がconfidenceで分岐しない。
- [x] AC-3: Experience Integration、Reflection、memory-updateのMemory書き込みが新しいcontractで動く。
- [x] AC-4: 既存のMemory作成・更新・重複・no-opの挙動が主要ケースで維持される。
- [x] AC-5: 要件・設計メモ・test fixtureが更新される。

## Tests

- FR-57: MemoryIntentからcreate、update、no-opが決まり、confidenceに依存しない。
- FR-58: ReflectionとExperience IntegrationのMemoryIntentが新しいcontractを通る。

## 実装メモ

- `MemoryIntentSchema`から`confidence`を削除した。
- `MemoryWriteService`の`low` no-op分岐を削除した。
- Experience Integration、Memory reconciliation、split、Reflectionから`confidence`引数を削除した。
- memory-update Eventのfixtureとtestを更新した。
- FR-58のconfidence/purpose導出記述を削除した。
