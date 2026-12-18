---
created_at: 2026-12-18
status: done
type: fix
plan: []
requirements: [FR-42, FR-90]
requires: agent
---

# 365 Reflectionの人物像更新を対象subjectのMemory・Eventへ限定する

## Background

Relationship Reflectorは一つのrelationshipTargetを渡されるが、固定入力にはAgentの全Memoryと全Eventが入り、Memoryのsubjectsも落としていた。複数人物が登場する会話で、ユーザーについてのMemoryがshiroの人物像へ、shiroについてのMemoryがユーザーの人物像へ混入した。PersonBasic抽出も複数subjectのMemoryを対象subjectの根拠として扱っていた。

## Scope

- ReflectionEventへsubjectsを保持する。
- Relationship Reflectorの固定入力を対象subjectだけのEvent・Memoryに限定する。
- PersonBasic抽出のMemory検索を対象subjectだけのMemoryに限定する。
- testを追加する。

## Out of scope

- 既存の汚染データ修復。
- Memory formationのsubject付与規則変更。
- Self Reflectorの入力変更。

## Acceptance criteria

- [x] AC-1: Relationship Reflectorは対象subjectだけのMemory・Eventを受け取る。
- [x] AC-2: 複数subjectのMemoryは人物像更新に使わない。
- [x] AC-3: PersonBasic抽出は対象subjectだけのMemoryを使う。
- [x] AC-4: testが通る。

## Tests

- FR-42: Relationship Reflectorのscope test。
- FR-90: PersonBasic retrievalのsubject scope test。


## 実装メモ

- ReflectionEventへsubjectsを保持し、EventExperienceのsubjectsから読み込むようにした。
- Relationship Reflectorの固定入力を、対象subjectだけの単一subject Event・Memoryに限定した。
- Relationship/PersonBasic Reflectorではskill_read以外の検索Toolを外し、他subjectのMemoryを検索できないようにした。
- PersonBasic抽出のhybrid retrievalへexactSubjectを追加し、複数subjectのMemoryを除外した。
- Relation scopeのunit test、exactSubjectのunit/integration testが成功した。
- unit 406件成功、1件失敗（作業ツリーの未コミットAttention設定によるconfig-lifecycleのみ）。integration 133件、system 81件が成功した。
- 既存の汚染dataは修復していない。
