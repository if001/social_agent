---
created_at: 2026-12-15
status: done
type: change
plan: []
requirements: [NFR-12]
requires: agent
---

# 320 Debug UI State pageへPersonKnowingProfileを表示する

## Background

Event画面にはprofileを表示したが、State画面ではsubjectごとのprofileを確認できない。

## Dependencies

- 306
- 307
- 308
- 317

## Scope

- Debug UI overviewへpersonKnowingProfilesを追加する。
- person_models / person_model_aspects / topic clusters / PersonBasicKnowledgeからprofileを計算する。
- State pageへprofileとscoreを表示する。
- integration testを追加する。

## Out of scope

- Debug UIのAgent self表示変更（301）。

## Acceptance criteria

- [x] AC-1: State pageでsubjectごとのprofileを表示する。
- [x] AC-2: basicCoverage / topicBreadth / topicDepth / personModelCoverageを表示する。
- [x] AC-3: selfは表示しない。
- [x] AC-4: testが通る。

## Tests

- NFR-12: debug-ui repository / page test。
