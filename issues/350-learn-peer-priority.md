---
created_at: 2026-12-17
status: done
type: change
plan: []
requirements: [FR-97]
requires: agent
---

# 350 相手の情報が少ない場合に相手を知る候補を優先する

## Background

shiroのidle Eventで、basicCoverage 0.345、personModelCoverage 0.313のとき、AttentionCandidateはconcern 0.236、basic-gap 0.212、person-depth 0.198となり、Concernが先行する。相手の情報が少ない段階では、相手を知る行動を増やしたい。

## Scope

- shiroのAttentionWeightをbasic 0.7、person 0.8、concern 0.35へ変更する。
- Desire Selectorのpromptで、基本情報又は人物像のcoverageが低く、Eventが直接の依頼・質問・訂正を要求しない場合、name-gap / basic-gap / person-depthをconcernより優先する。
- 条件を満たさない場合の既存の優先順位を維持する。

## Out of scope

- AttentionCandidateの計算式の変更。
- 他のAgentのAttentionWeightの変更。
- PersonBasicKnowledgeの抽出方法の変更。

## Acceptance criteria

- [x] AC-1: shiroのAttentionWeightがbasic 0.7、person 0.8、concern 0.35になっている。
- [x] AC-2: promptに基本情報・人物像の不足をConcernより優先する条件がある。
- [x] AC-3: Eventの直接要求がある場合は、その条件でConcernを不必要に下げない。
- [x] AC-4: testが通る。

## Tests

- FR-6, FR-7: shiroのInitial SelfのAttentionWeightを確認する。
- FR-77, FR-90, FR-97: Desire Selector promptの優先条件を確認する。


## 実装メモ

- shiroのAttentionWeightをbasic 0.7、person 0.8、concern 0.35へ変更した。
- Desire Selectorのpromptで、基本情報coverage又はpersonModelCoverageが低く、Eventが直接の依頼・質問・訂正を要求しない場合、name-gap / basic-gap / person-depthをconcernより優先する規則を追加した。
- 基本情報coverage又はpersonModelCoverageが低くても、Eventが直接の依頼・質問・訂正を要求する場合は既存の優先順位を維持する。
- unit全体401件が成功した。
