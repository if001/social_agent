---
created_at: 2026-12-15
status: created
type: change
plan: []
requirements: [FR-90, FR-94, NFR-11]
requires: agent
---

# 327 other person_modelの初期化とRelationship Reflection更新を実装する

## Background

self person_modelは実装済みだが、user / peerのperson_modelは作成されない。
Relationship Reflectorは旧text差分を出力している。

## Dependencies

- 326
- 300

## Scope

- configのpersonModelsからuser / peerのother person_modelを初期化する。
- Relationship Reflectorの出力をPersonModelChange[]へ変更する。
- other person_modelをobserver_agent_id != subject_idで更新する。
- aspectの部分更新、remove、confidence、versionを実装する。
- SelfChangeとother person_modelの書き込み対象を分離する。
- Reflectionのprompt / skill / testを更新する。

## Out of scope

- Context / Desire / Gate / Debug UIのother person_model参照への置換（328）。
- agent_states.relationshipsの削除（328）。

## Acceptance criteria

- [ ] AC-1: 初期化時にother person_modelが作成される。
- [ ] AC-2: Relationship Reflectionがother person_modelのaspectを更新する。
- [ ] AC-3: 部分更新で省略aspectが保持される。
- [ ] AC-4: observer != subjectの制約を守る。
- [ ] AC-5: testが通る。

## Tests

- FR-90 / NFR-11: Reflection / initialization integration test。
