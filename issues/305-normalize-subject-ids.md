---
created_at: 2026-12-14
status: created
type: change
plan: []
requirements: [FR-90, FR-94, NFR-11]
requires: agent
---

# 305 agent subject_idからagent: prefixを削除する

## Background

person_modelsのsubject_idをuser-mainまたはagents.idへ統一する。
その前提として、Memory / PersonBasicKnowledge / conversation / Eventのsubject_idから
`agent:` prefixを削除する。

## Dependencies

なし。

## Scope

- canonical subject resolverをbare agent IDへ変更する。
- peer判定を`agent:` prefixではなく`user-main`以外で行う。
- Memory / PersonBasicKnowledge / conversation / Eventのsubject_idをbare IDへ統一する。
- config/initial-selfのsubjectIdをbare IDへ変更する。
- 旧prefixを使うquery / slice / startsWithを削除する。
- test fixtureを更新する。

## Out of scope

- person_modelsへの統合。
- 既存データの移行。

## Implementation notes

- `user-main`は予約ID。
- agent subject_idは`agents.id`と同じ値。
- 旧`agent:`値の互換変換は行わない。
- conversation IDに含まれる`agent:`は対象外。

## Acceptance criteria

- [ ] AC-1: canonical resolverがagent IDを返す。
- [ ] AC-2: peer判定がprefixに依存しない。
- [ ] AC-3: configとtest fixtureに`agent:` subject_idがない。
- [ ] AC-4: 既存testが通る。

## Tests

- FR-94: canonical subject / conversation / debug-ui test。
- NFR-11: integration test。
