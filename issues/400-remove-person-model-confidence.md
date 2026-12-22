---
created_at: 2026-12-21
status: done
type: fix
plan: []
requirements: [FR-6, FR-46, FR-90, FR-97]
requires: agent
---

# 400 person_modelとPersonKnowingProfileからconfidenceを削除する

起点: [不完全さ・曖昧さを低減する感情・自律サイクル](../docs/work/notes/2026-12-21-incompleteness-autonomy-emotion-cycle.md)

## Background

MemoryはAgentにとっての事実として扱う方針だが、person_model aspectの`confidence`は`confirmed`だけを充足とみなし、`PersonKnowingProfile`の`aspectCoverage`を重み付けしている。Relationship Reflectorの出力・初期self config・DB・Debug UIにもconfidenceが残っている。Memoryと同様、person_modelもAgentの現在の事実モデルとして扱うため、confidenceを削除する。

## Dependencies

Issue 399とは独立。person_modelのconfidence削除と`PersonKnowingProfile`の再定義を1 Issueで行う。

## Scope

- `PersonModelConfidenceSchema`と、`PersonModelAspectRecord` / `PersonModelView` / `PersonModelChange` / `InitialPersonModelAspectConfig`からconfidenceを削除する。
- `RelationshipTargetSchema`とRelationship Reflectorの入力・出力・skillからconfidenceを削除する。
- `person_model_aspects`のDB columnとcheck constraintを削除し、migrationを作成して既存データを削除する。
- 初期self設定`config/initial-self/*.yaml`からconfidenceを削除する。
- `PersonKnowingProfile`のaspectCoverage / unfilled判定を、confidenceの重みではなくaspectの存在・形成元・更新時刻ベースへ変更する。
- Debug UI repository/query/viewからconfidenceの参照を削除する。
- `SelfChange`のRelationship before/afterからconfidenceを削除する。
- 関連unit/contract/integration testとrequirementを更新する。

## Out of scope

- `PersonBasicClaimSchema.confidence`（PersonBasicKnowledgeの抽出結果）は別の現在知識状態なので変更しない。
- person_model aspectの形成元・履歴の追加（Issue 402）。
- MemoryIntent.confidence削除（Issue 399）。

## Implementation notes

- `confirmed`だけで充足とみなす現在の挙動は廃止する。
- PersonKnowingProfileは、aspect summaryが存在し、形成元情報を持つかどうかで充足を判定する。形成元情報の本格導入はIssue 402で行うため、このIssueでは既存のsummary/updatedAtを基準に置き換える。
- 後方互換は不要。DB migrationはconfidence columnとconstraintをdropする。

## Acceptance criteria

- [x] AC-1: person_model contractと永続化からconfidenceがない。
- [x] AC-2: Relationship Reflector、初期self config、DB、Debug UI、SelfChange recordにconfidenceが残らない。
- [x] AC-3: PersonKnowingProfileがconfidenceを使わず、aspectの存在・形成元・更新時刻で充足を判定する。
- [x] AC-4: confidence列削除のmigrationが適用され、既存データが削除される。
- [x] AC-5: 関連testとFR-6 / FR-46 / FR-90 / FR-97の記述が更新される。

## Tests

- FR-6: Current Selfのaspectがconfidenceなしで生成・表示される。
- FR-90: Relationship Reflectorがconfidenceなしでperson_modelを更新する。
- FR-97: PersonKnowingProfileがconfidenceに依存せずcoverageを計算する。

## 実装メモ

- `PersonModelConfidenceSchema`とperson_model aspect / view / change / initial configから`confidence`を削除した。
- Relationship Reflector、Self/Relationshipのcommit、初期self、DB、Debug UI、reset処理からconfidenceを削除した。
- `person_model_aspects.confidence`をdropするmigration 0098を追加した。
- `PersonKnowingProfile`はaspectの存在とsummaryで充足を判定するよう変更した。
- 要件・設計ノート・ARCHITECTUREのconfidence記述を更新した。
