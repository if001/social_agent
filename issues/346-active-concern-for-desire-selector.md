---
created_at: 2026-12-16
status: doing
type: change
plan: []
requirements: [FR-90, FR-94]
requires: agent
---

# 346 Desire Selectorへactive Concernだけを渡す

## Background

Desire SelectorとContextLoaderは`state.concerns[0]`をConcernとして扱っていた。`state.concerns`はactiveとinactiveの両方を含むため、古いinactive Concernが渡る可能性がある。active Concernは常に1つなので、activeなものだけをConcernとして渡す。

## Scope

- Desire Selectorのpayloadでactive Concernだけを`currentConcern`へ渡す。
- ContextLoaderのAttentionCandidate生成でactive Concernのfocusを使う。
- 関連testを追加する。
- 設計メモの現行実装の注意を更新する。

## Out of scope

- Concernの生成、終了、focus更新の仕組み。
- Desire Selectorのprompt全体の再構成。

## Acceptance criteria

- [ ] AC-1: Desire Selectorへactive Concernだけが渡る。
- [ ] AC-2: AttentionCandidateのconcern候補がactive Concernのfocusを使う。
- [ ] AC-3: testが通る。

## Tests

- FR-90 / FR-94: Desire Selector payload、ContextLoader integration test。
