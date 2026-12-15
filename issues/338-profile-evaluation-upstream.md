---
created_at: 2026-12-16
status: created
type: docs
plan: []
requirements: [追加]
requires: human
---

# 338 PersonKnowingProfileの評価シナリオとrubricを上流文書へ反映する

## Background

Issue 333でContinuous Drive / Attention layerのprofile評価シナリオを追加した。
name-gap / basic-person / person-concernのscenario、rubric、Attention layerを評価対象にする判断は設計メモとIssueにのみあり、一次ドキュメントの評価シナリオ一覧、要件、テスト方針には定義されていない。

spec-analyze `change` の結果: [docs/work/analyze/2026-12-16-333-change.md](../docs/work/analyze/2026-12-16-333-change.md)

## Dependencies

なし。

## Scope

- PersonKnowingProfileをContinuous Drive / Attention layerで評価する要件を定義する。
- name-gap / basic-gap / person-depth / concernの評価scenarioとrubricを一次ドキュメント・要件・テスト方針へ反映する。
- Agent Coreへprofileを渡さないという既存制約と、評価対象layerの整合を確認する。

## Out of scope

- 新しいevaluation基盤。
- Agent Coreへprofileを渡す実装変更。

## Implementation notes

人の作業:

- 評価対象layerとrubricの承認。
- 一次ドキュメントを変更する場合の承認。

エージェントの作業:

- 評価シナリオ・rubricの追記案の作成。
- 影響範囲の調査。

## Acceptance criteria

- [ ] AC-1: PersonKnowingProfileの評価layerとscenarioが一次ドキュメントに定義されている。
- [ ] AC-2: name-gap / basic-gap / person-depth / concernのrubricが要件・テスト方針に反映されている。
- [ ] AC-3: Agent Coreへprofileを渡さない制約と評価方法が矛盾しない。
- [ ] AC-4: spec-analyze changeでCRITICAL / HIGHがない。

## Tests

- NFR-12 / FR-90 / FR-94: profile評価シナリオとrubricがトレースできること。
