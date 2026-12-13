---
created_at: 2026-12-14
status: done
type: change
plan: []
requirements: [NFR-12]
requires: agent
---

# 296 Debug UIへPersonBasicKnowledgeのevidence MemoryとConcern keep countを表示する

## Background

PersonBasicKnowledgeのknown項目が、どのMemoryに基づくかDebug UIで確認できなかった。
またactive Concernのkeep回数を確認できなかった。

## Scope

- person_basic_knowledgeのevidenceMemoryIdsからMemory本文を取得
- State pageのPersonBasicKnowledge表へevidence memory列を追加
- active Concern panelへkeep countを追加
- integration testを追加

## Acceptance criteria

- [x] known fieldに対応するMemory IDと本文が表示される。
- [x] active Concernのkeep countが表示される。
- [x] testが通る。
