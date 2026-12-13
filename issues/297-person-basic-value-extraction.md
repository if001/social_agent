---
created_at: 2026-12-14
status: doing
type: change
plan: []
requirements: [FR-90, FR-94, FR-89]
requires: agent
---

# 297 PersonBasicKnowledgeをfield別RAG検索とvalue保存へ変更する

## Background

現在のPersonBasicKnowledge抽出は直近Memoryからclaimを拾い、statementの語彙一致でevidenceを選んでいた。
そのため、基本情報のcoverageと実際の値（呼び名、仕事、住まい）を安定して保持できなかった。

既存のハイブリッドRAGでfieldごとにMemoryを検索し、LLMにfieldのvalueを作らせて保存する。

## Scope

- `person_basic_knowledge.value`を追加
- PersonBasicKnowledgeViewへvalueを追加
- subject × fieldごとの検索unitを作る
- 既存RetrievalServiceのハイブリッド検索を使う
- fieldごとに1 LLM call / 1 value
- evidenceMemoryIdsは検索候補を監査用に保存
- 既知・freshなfieldはskipし、unknown/staleを優先
- Debug UIへvalueを表示
- migration / Requirements / design / test更新

## Acceptance criteria

- [x] fieldごとにMemoryを検索してvalueを保存する。
- [x] 名前、仕事、住まいのvalueをPersonBasicKnowledgeから取得できる。
- [x] statementの語彙一致でevidenceを選ばない。
- [x] unknown/staleを優先し、既知fieldを毎回再抽出しない。
- [x] Debug UIにvalueとevidence Memoryを表示する。
- [x] testが通る。
