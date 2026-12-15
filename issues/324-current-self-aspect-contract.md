---
created_at: 2026-12-15
status: doing
type: change
plan: []
requirements: [FR-90, FR-94, NFR-12]
requires: agent
---

# 324 currentSelfをself aspectの契約へ変更する

## Background

self person_model、初期化、Reflection同期、ContextLoaderの参照は実装済みである。
ただしcurrentSelfは現在もidentity / disposition / selfStoryの旧shapeで、
Agent Core / Desire / Gate / Concern Createが旧fieldを参照している。

## Dependencies

- 300
- 305
- 318
- 319
- 322

## Scope

- CurrentSelfSchemaをcharacter / values / communicationStyle / boundaries / commitmentsへ変更する。
- PersistedSelfSchema / SelfSchemaはReflection側の責務として325で変更する。
- identity / disposition / selfStoryをcurrentSelfから削除する。
- ContextBuilder / ContextLoaderを新shapeへ変更する。
- Agent Core prompt view、Desire Selector、Observation Gate、Idle Conversation Gate、Peer Initiation Gate、AgentRuntimeを新shapeへ変更する。
- response / desire-selector / gate系skillとpromptを更新する。
- 関連testを更新する。

## Out of scope

- ReflectionInput / SelfMood / SelfChangeの更新（325）。
- config v2 / 旧DB column削除（326）。
- other person_model（327）。

## Acceptance criteria

- [ ] AC-1: currentSelfにidentity / disposition / selfStoryがない。
- [ ] AC-2: Agent Core / Desire / Gateがcharacter / values / communicationStyle / boundaries / commitmentsを参照する。
- [ ] AC-3: self person_modelのaspectがcurrentSelfへ反映される。
- [ ] AC-4: 関連testが通る。

## Tests

- FR-90 / NFR-12: Agent Core prompt unit test。
- FR-90 / NFR-11: context integration test。
