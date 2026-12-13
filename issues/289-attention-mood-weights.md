---
created_at: 2026-12-13
status: created
type: change
plan: []
requirements: [追加]
requires: agent
---

# 289 MoodとAttentionのbot別重み付け

起点: [RelationshipとPersonBasicKnowledgeの設計メモ](../docs/note/2026-12-13-person-knowledge-model.md)

## Background

PersonBasicKnowledgeのcoverageだけでは、今回どの候補を優先するか決まらない。
RelationshipStability、PersonFamiliarity、Memoryのhook、Moodを合成し、botごとの個性として重みを設定する。

## Dependencies

288。

## Scope

- Attention candidate score
- bot別weight設定
- RelationshipStability / PersonFamiliarity
- Mood bias
- Desire Selectorへ上位候補を渡す
- Debug UIでscoreを確認
- test

## Out of scope

- PersonBasicKnowledgeの抽出
- Memory schemaの変更

## Acceptance criteria

- [ ] botごとにattention weightを設定できる。
- [ ] Moodが候補の重みを調整する。
- [ ] 慎重なbotと好奇心の強いbotで候補順が変わる。
- [ ] Desire Selectorが上位候補を参照する。
- [ ] testが通る。

## Tests

- 不安定な関係では人物理解が優先される
- 安定時は探索が優先される
- bot設定で重みが変わる
