---
created_at: 2026-12-15
status: done
type: change
plan: []
requirements: [FR-90, FR-94]
requires: agent
---

# 315 Desire SelectorでPersonKnowingProfileを使う

## Background

ContextへPersonKnowingProfileを渡したが、Desire Selectorのpayloadとpromptでは使っていない。

## Dependencies

- 314

## Scope

- Desire SelectorのpayloadへpersonKnowingProfileを追加する。
- profileの値に応じたfocus選択の指示をpromptへ追加する。
- unit testを追加する。

## Out of scope

- Attention候補の置換（303）。
- Agent Core prompt（303）。

## Acceptance criteria

- [x] AC-1: payloadにpersonKnowingProfileが含まれる。
- [x] AC-2: basicCoverage / topicBreadth / topicDepth / personModelCoverageをfocus選択に使う指示がある。
- [x] AC-3: Stageを固定値として使わない。
- [x] AC-4: testが通る。

## Tests

- FR-90: Desire Selector prompt test。
