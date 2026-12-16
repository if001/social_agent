---
created_at: 2026-12-16
status: done
type: change
plan: []
requirements: [NFR-11, NFR-12]
requires: agent
---

# 339 自己変化監査の旧契約とDebug UIの旧表示を整理する

## Background

Issue 324〜338の確認で、旧Relationship / 旧Self契約の残存とDebug UIの旧表示が見つかった。削除方針が確認されたため、残存する旧field制約と旧表示を整理する。

## Scope

- `self_change_records`から旧target `relationships`と旧self field（identity / disposition / selfStory）を削除する。
- 旧値を持つ既存recordを削除し、schemaとmigrationを更新する。
- Event詳細のattentionCandidates概要に`reason`を表示する。
- Event詳細のExperience Integrationから旧relationships state change集計を削除する。
- testを更新する。

## Out of scope

- AgentStateSchemaのConcern分離。
- PersonKnowingProfileのperson-depth生成元変更。
- 評価シナリオ6〜8。

## Implementation notes

- 本番DBに旧self fieldのself_change_recordsが6件、旧relationships targetは0件あることを確認済み。ユーザー承認に基づき削除する。
- `Debug Ui repository`のperson_models由来relationship metricsは現行機能のため維持する。

## Acceptance criteria

- [x] AC-1: self_change_recordsの旧target / 旧field許容がなくなる。
- [x] AC-2: 旧target / 旧fieldの既存recordが削除される。
- [x] AC-3: Event詳細でattentionCandidatesのreasonが表示される。
- [x] AC-4: Event詳細のExperience Integrationに旧relationships state change集計がない。
- [x] AC-5: testが通る。

## Tests

- NFR-11 / NFR-12: schema migration、Debug UI unit / integration test。


## 実装メモ

- schemaの`self_change_records`制約から旧target `relationships`と旧self field `identity` / `disposition` / `selfStory`を削除した。
- migration 0092で旧recordを削除してから制約を差し替えた。本番DBでは旧field 6件を削除し、残存record 2件を確認した。
- Event詳細のattentionCandidates概要に`reason`を表示するよう修正した。
- Event詳細のExperience Integrationから旧`relationships` state change集計を削除した。Metrics pageのperson_models由来Relationship metricsは維持した。
- 追加test:
  - Debug UI Event viewのreason表示と旧relationshipChanges非表示
  - 本番/テストDBのself_change_records制約の検査
