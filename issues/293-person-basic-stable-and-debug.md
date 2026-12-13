---
created_at: 2026-12-13
status: done
type: change
plan: []
requirements: [FR-90, FR-94, NFR-12]
requires: agent
---

# 293 PersonBasicKnowledgeのstable表示と未熟知時の話題抑制

## Background

PersonBasicKnowledgeのstableがAgentCoreInputにあったが、Debug UIで確認できなかった。
また、名前や基本情報を知らない間にConcernの深い話題を優先しない規則をDesire Selectorへ明示する必要があった。

## Scope

- PersonBasicKnowledgeViewへstableを追加
- stableをPersonBasicKnowledgeのcore fieldから算出
- Debug UI State pageへstable、known数、gap base scoreを表示
- Event pageへAttention候補/scoreを表示済みの確認
- Desire Selector promptへstable=false時の話題抑制を追加
- test/docs更新

## Acceptance criteria

- [x] State pageでstableが分かる。
- [x] person-gap scoreを確認できる。
- [x] stable=false時にConcernの深い話題を抑制する。
- [x] stable=trueなら残りのunknownだけを優先しない。
- [x] testが通る。
