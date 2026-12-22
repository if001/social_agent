---
created_at: 2026-12-14
status: done
type: change
plan: []
requirements: [FR-90, FR-94, NFR-11]
requires: agent
---

# 300 person_models / topic clusterのDB schemaと型を追加する

## Background

self/otherの人物像を一つのテーブルへ統合し、Memoryのtopic clusterを増分更新できるようにする。
設計は `docs/work/notes/2026-12-14-knowing-stage-layers.md` に従う。

## Dependencies

なし。

## Scope

- `person_models` / `person_model_aspects` を追加する。
- `person_topic_clusters` / `person_topic_assignments` を追加する。
- PersonModel / PersonModelAspect / topic clusterのdomain型とrepository interfaceを追加する。
- migrationを生成し、test DBへ適用する。
- 既存テーブルの削除と既存コードの置換は後続Issueで行う。

## Out of scope

- SelfChange / Relationshipの実処理。
- Context Loader / Agent Core / Desireの置換。
- 既存Relationship / self fieldの削除。

## Implementation notes

- person_modelsはobserver_agent_idとsubject_idで一意にする。
- subject_idはuser-mainまたはagents.idをapplication validationする。
- role / subject_kind / identityは追加しない。
- aspectはcharacter / values / communicationStyle / boundaries / stance。
- profileは保存せず、clusterとaspectから計算する。
- 旧データ移行は行わない。

## Acceptance criteria

- [x] AC-1: person_models / person_model_aspects / topic cluster tablesが存在する。
- [x] AC-2: 型とrepositoryが参照できる。
- [x] AC-3: migrationがtest DBへ適用できる。

## Tests

- NFR-11: schema integration testでテーブルと制約を確認する。
