---
created_at: 2026-12-15
status: created
type: change
plan: []
requirements: [FR-90, FR-94]
requires: agent
---

# 331 Concern focus選択へPersonKnowingProfileを反映する

## Background

PersonKnowingProfileはAttentionとDesireへ渡っているが、Concernのfocus選択には使っていない。

## Dependencies

- 324
- 308
- 310

## Scope

- ConcernFocusContextへsubjectIdとPersonKnowingProfileを渡す。
- Concern作成・focus更新のpromptでbasicCoverage / topicBreadth / topicDepth / personModelCoverageを使う。
- active Concernの強制close・focus書き換えは行わない。
- ConcernCreationContextを新Self shapeへ対応させる。
- testを追加する。

## Out of scope

- active Concernの自動変更。
- Debug UI（332）。
- evaluation（333）。

## Acceptance criteria

- [ ] AC-1: Concern作成時にprofileが渡される。
- [ ] AC-2: profileに応じて人物関心・興味関心の候補重みが変わる。
- [ ] AC-3: active Concernは強制変更されない。
- [ ] AC-4: testが通る。

## Tests

- FR-90 / FR-94: concern create unit / integration test。
