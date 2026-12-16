---
created_at: 2026-12-16
status: done
type: change
plan: []
requirements: [FR-77, FR-90, FR-97]
requires: agent
---

# 347 Desire Selectorのpromptを入力を役割と優先順位で整理する

## Background

Desire Selectorのpromptは入力12層、判断手順、field方針、motiveKind、Mood方針、intention定義を1つに含み、約9,200文字ある。優先順位が複数の箇所に分かれ、同じ判断をprofileとAttentionCandidateの両方から説明している。

## Scope

- 入力を拘束、方向、相手の知識、自分と根拠、補助、調整の役割に分ける。
- 判断優先順位を1か所へまとめる。
- AttentionCandidateを候補の主な入力とし、profileから候補を作り直さない。
- runtimeConstraintsをpayloadへ追加し、commitmentsの重複入力を削除する。
- promptの入力説明と現在のAttentionCandidateの計算元を一致させる。
- testを更新する。

## Out of scope

- Continuous Driveのscore計算の変更。
- AttentionCandidateの生成元の変更。
- Concern lifecycleの変更。

## Acceptance criteria

- [x] AC-1: 入力の役割と判断の優先順位が1か所に整理されている。
- [x] AC-2: promptが参照する入力がpayloadに存在する。
- [x] AC-3: 重複した入力を削除する。
- [x] AC-4: 既存の判断方針を維持する。
- [x] AC-5: testが通る。

## Tests

- FR-77 / FR-90 / FR-97: Desire Selector prompt、payload、Mood、predictionContextのunit test。


## 実装メモ

- promptの入力を拘束、方向、相手の知識、自分と根拠、補助、調整の6つへ分けた。
- 判断の優先順位を1か所へまとめた。
- AttentionCandidateを候補の主な入力とし、profileの数値から候補を作り直さないことを明記した。
- runtimeConstraintsをpayloadへ追加し、トップレベルのcommitmentsを削除した。
- 基本情報のfield優先順、motiveKindのguardrail、predictionContext、Mood、intention定義を維持した。
- AttentionCandidateのsource説明を未充足aspectとtopic不足へ合わせた。
- promptが参照するfield名をPersonBasicKnowledgeの実際のfield名へ合わせた。
- unit testを更新し、全件成功した。
