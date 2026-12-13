---
created_at: 2026-12-14
status: done
type: change
plan: []
requirements: [NFR-12]
requires: agent
---

# 298 Debug UIのPersonBasicKnowledgeからevidence memory列を削除する

## Background

PersonBasicKnowledgeにvalueを表示するため、evidence memory列は不要になった。

## Scope

- State pageのPersonBasicKnowledge表からevidence memory列を削除
- test確認

## Acceptance criteria

- [x] State pageにvalueが表示される。
- [x] evidence memory列が表示されない。
- [x] testが通る。
