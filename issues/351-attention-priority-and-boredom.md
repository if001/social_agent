---
created_at: 2026-12-17
status: done
type: change
plan: []
requirements: [FR-77, FR-90, FR-97]
requires: agent
---

# 351 AttentionCandidateを優先し、playの反復に飽きを反映する

## Background

shiroのidle Eventでは、basicCoverageとpersonModelCoverageが低く、AttentionCandidateの上位にbasic-gapとperson-depthが出ていても、Desireがactive Concernのplayを選び続けた。最新のidleではactive ConcernがAttentionCandidateに含まれていなかった。

また、同じplayとConcernが続いてもMoodにboredomが出ず、playが長く続いた。Agent CoreのFeeling定義はboredomを検索・失敗・作業の反復に限定している。

## Scope

- Desire Selectorの判断優先順位でAttentionCandidateをcurrentConcernより先に確認する。
- currentConcernがAttentionCandidateに含まれず、profileの情報が少ない場合は、Eventが直接そのConcernを要求しない限りfocusにしない。
- 同じplay・Concern・検索が新しい問い・事実・変化なしに続く場合、boredomが低くても同じplayを続けない。
- Agent CoreのFeeling定義で、同じplay・Concern・会話の反復もboredomに含める。
- AttentionWeightは変更しない。

## Out of scope

- AttentionCandidateの計算式の変更。
- ConcernLifecycleの変更。
- AffectDynamicsの自動計算の変更。

## Acceptance criteria

- [x] AC-1: AttentionCandidateがcurrentConcernより先に判断される。
- [x] AC-2: currentConcernがAttentionCandidateにない場合、profileが低いidleではConcernをfocusにしない。
- [x] AC-3: 同じplayの反復でboredomを選び、同じplayを続けない指示がある。
- [x] AC-4: testが通る。

## Tests

- FR-77, FR-90, FR-97: Desire Selector promptの優先順位と反復の扱いを確認する。


## 実装メモ

- 最新idle Eventではconcern候補がAttentionCandidateに含まれず、basic-gapが上位でもDesireがcurrentConcernを選んでいた。
- Desire Selectorの優先順位をattentionCandidates、currentConcernの順にする。
- currentConcernがAttentionCandidateにない場合、profileが低いidleではEventの直接要求がない限りfocusにしない。
- Agent Coreのboredom定義へ同じplay・Concern・会話の反復を含める。
- Desire SelectorはMoodのboredomが低くても、履歴で同じplayが続く場合は同じplayを続けない。
- AttentionWeightは変更していない。最新idleではbasic-gapがすでに上位だったため。
- unit全体401件が成功した。
