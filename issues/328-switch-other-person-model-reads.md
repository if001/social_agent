---
created_at: 2026-12-15
status: stop
type: change
plan: []
requirements: [FR-90, FR-94, NFR-11, NFR-12]
requires: agent
---

# 328 other person_modelをContextと各層へ接続し、relationshipsを削除する

## Background

other person_modelの書き込みができても、Context / Desire / Gate / Concern Create / Debug UIは
agent_states.relationshipsのtextを読んでいる。

## Dependencies

- 324
- 327

## Scope

- ContextLoader / ContextBuilder / Desire Selector / Idle Gate / Peer Gate / Concern Creation / ReflectionInputからrelationships参照を削除する。
- other person_model viewから人物像を渡す。
- agent_states.relationshipsを削除する。
- initialState.relationshipsを削除する。
- Debug UIのRelationship表示をperson_modelsへ移行する。
- testを更新する。

## Out of scope

- selfのconfig / DB削除（326）。
- Debug UIのprofile metric追加（332）。

## Acceptance criteria

- [ ] AC-1: Contextと各層がother person_modelを読む。
- [ ] AC-2: agent_states.relationshipsとconfigのrelationshipsが存在しない。
- [ ] AC-3: Peer判定とDebug UIがperson_modelsを使う。
- [ ] AC-4: testが通る。

## Tests

- FR-90 / FR-94: context / gate / reflection integration test。
- NFR-12: debug-ui unit test。

## 分割後

残りのScopeを分割した。

- 334 other person_model context integration
- 335 remove relationships state / config / reflection / debug
