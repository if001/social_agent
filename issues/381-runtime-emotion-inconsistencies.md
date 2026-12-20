---
created_at: 2026-12-20
status: created
type: change
plan: []
requirements: [FR-9, FR-43]
requires: agent
---

# 381 残響の脱落、Gateの対象露出、Event時間の抜けを修正する

起点: [実装レビュー](../docs/work/reviews/2026-12-20-emotion-motivation-implementation-review.md)

## Background

設計では残響は対象を持たず、別の相手への応答へ漏れる。現在expressionPolicyは対象一致の感情があると他所の残響を落とす。Idle/Peer Gateは残響の元のtargetLabelを露出する。また、Agent Coreを通らないcommit経路ではEvent時間の減衰が進まない。

## Dependencies

- [378](378-prediction-reward-emotion-input.md)

## Scope

- expressionPolicyで、対象一致の感情と対象外の残響を分けて合成する。
- activity / future / situationの対象を現在Eventの対象として扱う条件を定義する。
- Idle / Peer Gateのpayloadから残響の元のtargetLabelを除く。
- Agent Coreを通らないcommit経路でEvent時間を進めるか、進めないEventを設計として明示する。
- Prompt、test、設計メモを更新する。

## Out of scope

- 未来接近の時間モデル。
- 複数感情の温度合成に対する未決の数値決定。
- 第三者subjectのtargetId解決。

## Implementation notes

- 対象一致の主感情と、対象外の残響を別々に保持し、主感情が残響を消去しない。
- 残響は対象を持たないviewにし、Gateの対象選択へ使わない。
- 減衰はEvent単位の設計なので、Agent Coreを通らないEventを経験時間から外すなら、そのEvent種別を列挙する。
- 既存の`desireExpressionPolicy`のtone/intensity/guidance契約を維持する。

## Acceptance criteria

- [ ] AC-1: 対象一致の感情があっても、他所の残響がexpressionPolicyに残る。
- [ ] AC-2: Gateは残響の元のtargetLabelを表示しない。
- [ ] AC-3: Agent Coreを通らないEventの時間扱いが設計と実装で一致する。
- [ ] AC-4: 対象外の感情を直接Actionの指示にしない。
- [ ] AC-5: promptとtestが更新される。

## Tests

- FR-9: 対象一致の怒りと別対象の残響を同時に表現する。
- FR-9: residualがGateの対象候補として表示されない。
- FR-43: 減衰対象のEventが明示された経路でEvent時間が進む。
