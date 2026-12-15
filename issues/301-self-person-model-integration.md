---
created_at: 2026-12-14
status: stop
type: change
plan: []
requirements: [FR-90, FR-94, NFR-11, NFR-12]
requires: agent
---

# 301 selfをperson_modelsへ移行する

## Background

currentSelfをidentity / disposition / selfStoryからperson_model aspectsへ置き換える。

## Dependencies

- 300
- 305

## Scope

- self person_modelsを初期化scriptで作成する。
- currentSelfをcharacter / values / communicationStyle / boundaries / commitmentsへ移行する。
- ReflectionInput / SelfChangeをperson_model aspects更新へ移行する。
- Context Loader / Agent Core / Desire /各Gate / Concern focusのself参照を更新する。
- config/initial-selfからidentity / initialDisposition / sharedDisposition / selfNarrative / selfContinuity / selfStory / relationshipsを削除する。
- agents.identity / initial_disposition、agent_families.shared_disposition / base_instruction、agent_states.disposition / self_storyを削除する。

## Out of scope

- other person_modelsへのRelationship移行。
- topic clustering / person-depth / Continuous Drive。

## Implementation notes

- self rowはobserver_agent_id = subject_idとする。
- 既存データ移行はしない。
- personaは発話スタイル、self person_modelは現在の自己理解として扱う。

## Acceptance criteria

- [ ] AC-1: self person_modelがない場合にAgent起動が失敗する。
- [ ] AC-2: currentSelfにidentity / disposition / selfStoryがない。
- [ ] AC-3: SelfChangeがself aspectsを更新する。
- [ ] AC-4: Agent Core / Desire / Gateが新currentSelfで動作する。
- [ ] AC-5: 旧fieldと旧config項目が削除されている。

## Tests

- FR-90 / FR-94: contextとSelfChangeのintegration test。
- NFR-12: Agent Core promptのunit test。

## 分割後

残りのScopeを分割した。

- 324 currentSelf aspect contract
- 325 self reflection aspect migration
- 326 self config / old fields removal
