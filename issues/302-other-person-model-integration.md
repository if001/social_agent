---
created_at: 2026-12-14
status: stop
type: change
plan: []
requirements: [FR-90, FR-94, NFR-11, NFR-12]
requires: agent
---

# 302 otherのRelationshipをperson_modelsへ移行する

## Background

Relationship textをperson_model aspectsへ移行し、agent_states.relationshipsを削除する。

## Dependencies

- 300
- 305

## Scope

- Relationship Reflectorをperson_model aspectsの差分更新へ移行する。
- other person_modelをobserver_agent_id != subject_idで更新する。
- Context Loader / ReflectionInput / Peer Gate / Debug UIからrelationships参照を削除する。
- person_models.versionを更新する。
- agent_states.relationshipsを削除する。

## Out of scope

- self person_model（301）。
- topic clustering / Continuous Drive（303）。

## Implementation notes

- 部分更新とし、省略aspectは保持する。
- aspect updateはversion管理する。
- 既存Relationshipデータは移行しない。

## Acceptance criteria

- [ ] AC-1: Relationship Reflectionがother person_modelを更新する。
- [ ] AC-2: agent_states.relationshipsが存在しない。
- [ ] AC-3: Peer判定とDebug UIがperson_modelsを使う。
- [ ] AC-4: SelfChangeとRelationshipの書き込み対象が分離される。

## Tests

- FR-90 / FR-94: ReflectionとContextのintegration test。
- NFR-11: migration test。

## 分割後

残りのScopeを分割した。

- 327 other person_model write path
- 328 switch other person_model reads
