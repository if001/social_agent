---
created_at: 2026-12-15
status: created
type: change
plan: []
requirements: [FR-90, NFR-11, NFR-12]
requires: agent
---

# 335 relationshipsをstate / config / Reflection / Debug UIから削除する

## Background

334で人物像の読み取りをother person_modelへ移しても、
AgentState / agent_states.relationships / configのrelationships /
ReflectionInput / SelfChange / Debug UIには旧textが残る。

## Dependencies

- 334

## Scope

- AgentStateSchema / agent_states.relationshipsを削除する。
- config/initial-selfのinitialState.relationshipsを削除する。
- ReflectionInput / #state / SelfChangeからrelationshipsを削除する。
- Debug UIのRelationship表示をperson_modelsへ移行する。
- agent-context-toolsのrelationship_searchをperson_models参照へ移行する。
- 旧RelationshipSchema / RelationshipChangeSchemaを使わない。
- migration / testを更新する。

## Out of scope

- other person_modelの更新ロジック（327で完了）。
- Debug UIのprofile metric追加（332）。

## Acceptance criteria

- [ ] AC-1: AgentState / config / DBにrelationshipsが存在しない。
- [ ] AC-2: Reflection / Debug UI / toolがperson_modelsを読む。
- [ ] AC-3: testが通る。

## Tests

- FR-90 / NFR-11: reflection / debug-ui / context integration test。
