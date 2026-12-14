---
created_at: 2026-12-15
status: done
type: change
plan: []
requirements: [FR-90, FR-94, NFR-11]
requires: agent
---

# 314 PersonKnowingProfileをContextへ渡す

## Background

PersonKnowingProfileを計算するserviceはできたが、AgentCoreInput / Desire Selectorへ渡していない。

## Dependencies

- 310
- 313

## Scope

- AgentCoreInputへpersonKnowingProfileを追加する。
- Context Loaderでevent subjectのprofileを計算する。
- Context BuilderでpersonKnowingProfileを通過させる。
- integration testを追加する。

## Out of scope

- Attention候補の置換（303）。
- Desire Selectorのprompt変更（303）。
- Debug UI（304）。

## Acceptance criteria

- [x] AC-1: ContextにpersonKnowingProfileが入る。
- [x] AC-2: subjectがないEventではpersonKnowingProfileがない。
- [x] AC-3: self modelはprofile対象外のまま。
- [x] AC-4: testが通る。

## Tests

- FR-90 / NFR-11: context integration test。
