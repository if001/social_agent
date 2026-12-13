---
created_at: 2026-12-13
status: done
type: change
plan: []
requirements: [FR-90, FR-94, NFR-12]
requires: agent
---

# 294 stable表示と基本情報質問の優先を明確化する

## Background

State pageでstableを確認できるようにし、PersonBasicKnowledgeがunknownの間は
名前や基本情報を知る質問を優先する必要があった。
knownが多い場合は、PersonBasicKnowledge以外のユーザー情報やweb調査を選んでよい。

## Scope

- State pageへstable / known数 / gap base scoreを表示
- 関係のあるsubjectでPersonBasicKnowledge行がない場合も全field unknownで表示
- Desire Selector promptへstable=false時の基本情報質問優先を明記
- stable=true時は他のユーザー情報・web調査・Concernを許可
- test/docs更新

## Acceptance criteria

- [x] State pageでstableが分かる。
- [x] person-gap scoreを確認できる。
- [x] stable=false時に基本情報質問がconcernより優先される。
- [x] stable=true時に他の話題・web調査を選べる。
- [x] testが通る。
