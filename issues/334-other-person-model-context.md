---
created_at: 2026-12-15
status: doing
type: change
plan: []
requirements: [FR-90, FR-94, NFR-12]
requires: agent
---

# 334 other person_modelをAgentCoreInputと各層へ接続する

## Background

other person_modelは初期化・Reflection更新まで実装済みだが、
Context / Memory query / Desire / Gate / Observation Gate / Concern Createは
まだagent_states.relationshipsのtextを読んでいる。

## Dependencies

- 324
- 327

## Scope

- AgentCoreInputへotherPersonModels viewを追加する。
- ContextLoader / ContextBuilderがother person_modelを渡す。
- MemoryQuery / Desire Selector / Idle Gate / Peer Gate / Observation Gate / Concern Creationをother person_model参照へ変更する。
- 人物像はaspect summaryからID-freeの自然言語viewへ整形する。
- 関連testを更新する。

## Out of scope

- AgentState / DB column / configのrelationships削除（335）。
- ReflectionInput / SelfChangeのrelationships削除（335）。
- Debug UIのRelationship表示（335）。

## Acceptance criteria

- [ ] AC-1: AgentCoreInputにotherPersonModelsが入る。
- [ ] AC-2: Context / Desire / Gate / Concern作成がother person_modelを使う。
- [ ] AC-3: LLM入力にsubjectIdが露出しない。
- [ ] AC-4: testが通る。

## Tests

- FR-90 / NFR-12: context / gate / concern integration test。
