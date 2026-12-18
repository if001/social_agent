---
created_at: 2026-12-18
status: done
type: change
plan: []
requirements: [FR-90, FR-97]
requires: agent
---

# 361 Desire Selectorの優先順位をEventではなく感情・欲求とRelationshipへ寄せる

## Background

昨今の会話では、相手を知るためのperson_model学習候補がAttentionCandidateの上位にあっても、相手の遊び提案への応答としてplayが選ばれていた。Eventの事実・依頼・宛先を優先し、直接の依頼を例外にしていたためである。

このAgentのコンセプトでは、Eventの依頼は命令ではなく、現在のMood、欲求、Concern、AttentionCandidate、Self、RelationshipからDesireを決める。依頼に従うかはRelationshipに応じて変わる。

## Scope

- Eventの事実・依頼・宛先をDesireの優先順位から外す。
- person_model学習候補を、play / rest / currentConcern / Eventの依頼・提案より優先する。
- Eventの依頼・提案への対応をSelfとother person_modelのRelationshipから決める。
- 宛先はActionの配送先として扱う。
- prompt、Requirement、testを更新する。

## Out of scope

- Runtimeによる依頼拒否の強制。
- Relationship schemaの変更。
- ProcessStateの変更。

## Acceptance criteria

- [x] AC-1: Eventの事実・依頼・宛先がDesireの優先順位を決めない。
- [x] AC-2: Eventが直接の依頼・質問・訂正でも、person_model学習候補が上位なら優先される。
- [x] AC-3: 依頼・提案への対応がRelationshipとSelfから決まる。
- [x] AC-4: testが通る。

## Tests

- FR-90, FR-97: Desire Selector prompt test。


## 実装メモ

- Desire Selectorの優先順位からEventの事実・依頼・宛先を外した。
- Eventの直接依頼を理由にperson_model学習候補を下げる例外を削除した。
- 基本情報・人物像の学習候補が上位なら、play / rest / currentConcern / Eventの依頼・提案より優先するようにした。
- Eventの依頼・提案への対応をSelfのvalues / stance / boundariesとother person_modelのRelationshipから決める規則を追加した。
- 宛先はActionの配送先でありDesireの優先順位を決めないと明記した。
- Desire Selector prompt testとtypecheckが成功した。
