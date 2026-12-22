---
created_at: 2026-12-21
status: done
type: change
plan: []
requirements: [FR-6, FR-90, FR-97]
requires: agent
---

# 402 person_model aspectの形成元と更新履歴を保持する

起点: [不完全さ・曖昧さを低減する感情・自律サイクル](../docs/work/notes/2026-12-21-incompleteness-autonomy-emotion-cycle.md)

## Background

person_model aspectはReflectionやRelationship Reflectorで更新されるが、どのMemory・Event・Reflectionから形成されたか、以前の内容が何だったかを直接辿る構造が弱い。aspectはSelfとRelationshipの現在の事実モデルになるため、形成元と全履歴を保持し、後から誤形成・古さを検証できるようにする。

## Dependencies

Issue 400のconfidence削除後に実装する。

## Scope

- person_model aspectへ形成元Memory・Event・Reflectionの参照と更新時刻を持たせる。
- aspectの作成・更新・削除をappend-onlyの履歴として保存する。
- SelfとRelationshipは同じperson_model aspectの形成元・履歴から辿れるようにする。
- Relationship ReflectorとReflectionのcommitで形成元を記録する。
- 初期self configから作るaspectにも形成元（初期設定）を記録する。
- migration、repository、test、要件・設計を更新する。

## Out of scope

- person_model confidence（Issue 400で削除）。
- Memoryの履歴（Issue 401）。
- 通常想起への関連履歴提示（Issue 403）。

## Implementation notes

- 形成元はモデルへ生IDとして渡さない。内部監査・Debug・Reflectionで使う。
- 現在のaspectは最新版として維持し、Relationship viewはその最新版から作る。
- 履歴は全件保持する。
- 既存person_modelにも初期履歴を補完する。

## Acceptance criteria

- [x] AC-1: aspectの作成・更新・削除で、形成元Memory・Event・Reflectionとbefore/afterが履歴に残る。
- [x] AC-2: SelfとRelationshipの現在viewは最新aspectから作られる。
- [x] AC-3: 初期self設定にも形成元が記録される。
- [x] AC-4: 既存person_modelの初期履歴が保持される。
- [x] AC-5: migration、repository、test、要件・設計が更新される。

## Tests

- FR-90: Relationship Reflectorの変更が形成元とbefore/after付きで記録される。
- FR-6: Selfのaspect変更が同じ履歴構造で記録される。

## 実装メモ

- `person_model_aspects`に形成元Memory/Event、Reflection ID、sourceKindを追加した。
- `person_model_aspect_histories`を追加し、initial/reflection/runtime/backfillの変更をappend-onlyで保存する。
- 初期self、Relationship Reflector、Self Reflector、person model repositoryの更新から履歴を記録する。
- `PostgresPersonModelHistoryRepository`を追加した。
- migration 0100で既存aspectをbackfillした。
- 要件FR-6とARCHITECTUREを更新した。
