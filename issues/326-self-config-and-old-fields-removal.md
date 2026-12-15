---
created_at: 2026-12-15
status: created
type: change
plan: []
requirements: [FR-90, NFR-11, NFR-12]
requires: agent
---

# 326 selfのconfig v2と旧field削除を完了する

## Background

self person_modelは作成・更新されるが、config/initial-selfは旧fieldを残し、
agents.identity / initial_disposition、agent_families.shared_disposition / base_instruction、
agent_states.disposition / self_storyも残っている。
また、self person_modelがないAgentの起動時検証も未実装である。

## Dependencies

- 324
- 325

## Scope

- config/initial-selfをpersonModels / aspects形式へ変更する。
- initialDisposition / sharedDisposition / selfNarrative / selfContinuity / selfStory / baseInstructionを削除する。
- agents.identity / initial_disposition、agent_families.shared_disposition / base_instruction、agent_states.disposition / self_storyを削除する。
- 初期化・reset scriptを新configへ対応させる。
- self person_modelがないAgentを起動時に失敗させる。
- migration / config test / integration testを更新する。

## Out of scope

- initialState.relationships / agent_states.relationshipsの削除（328）。
- other person_modelのReflection更新（327）。

## Acceptance criteria

- [ ] AC-1: configがpersonModels / aspects形式でselfを初期化する。
- [ ] AC-2: 旧self columnと旧config項目が存在しない。
- [ ] AC-3: self person_modelがないAgentの起動が失敗する。
- [ ] AC-4: testが通る。

## Tests

- FR-90 / NFR-11: config / initialization integration test。
- NFR-12: context test。
