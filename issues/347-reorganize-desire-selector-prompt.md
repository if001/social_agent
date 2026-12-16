---
created_at: 2026-12-16
status: doing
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

- [ ] AC-1: 入力の役割と判断の優先順位が1か所に整理されている。
- [ ] AC-2: promptが参照する入力がpayloadに存在する。
- [ ] AC-3: 重複した入力を削除する。
- [ ] AC-4: 既存の判断方針を維持する。
- [ ] AC-5: testが通る。

## Tests

- FR-77 / FR-90 / FR-97: Desire Selector prompt、payload、Mood、predictionContextのunit test。
