---
created_at: 2026-12-13
status: done
type: change
plan: []
requirements: [FR-90, FR-94, NFR-12]
requires: agent
---

# 290 Attentionの安定判定とPersonBasicの複数抽出を修正する

## Background

289の実装ではRelationshipStabilityをRelationship entryの有無で判定し、Attention候補の意図も「新しい遊び候補」と誤解していた。
またPersonBasic抽出は1 Reflection 1claimで、複数Memoryを扱えなかった。

## Scope

- RelationshipStabilityをPersonBasicKnowledgeのcore fieldから判定
- concern候補を相手をよく知らない間は抑制
- 新しいplay候補は追加しない
- PersonBasicKnowledge抽出をMemory単位で複数回呼べるようにする
- LLM出力は1claimのまま
- test/docs更新

## Acceptance criteria

- [x] 相手をよく知らない間はconcernよりperson-gapが上位になる。
- [x] 相手をよく知るとconcernを選べる。
- [x] 1 Reflectionで複数MemoryのPersonBasic claimを抽出できる。
- [x] LLM出力は1claimのまま。
- [x] 全testが通る。
