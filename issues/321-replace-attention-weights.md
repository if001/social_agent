---
created_at: 2026-12-15
status: doing
type: change
plan: []
requirements: [FR-90, FR-94]
requires: agent
---

# 321 AttentionWeightsをContinuous Driveのweightへ置き換える

## Background

ContextLoaderのAttentionはContinuous Drive候補へ切り替わったが、
configは旧AttentionWeightsを使い続けており、新しいweightが反映されない。
旧person-gap / person-memory候補も残っている。

## Dependencies

- 316

## Scope

- AttentionWeightsSchemaをContinuous Driveのweightへ置き換える。
- config/initial-selfのattentionを新しいweightへ更新する。
- ContextLoaderからContinuous Driveへweightを渡す。
- 旧attention.tsと旧attention testを削除する。
- AttentionCandidateSchemaから旧kindを削除する。
- testを更新する。

## Out of scope

- Concern focusのprofile利用（303）。
- Agent Core / Debug UI（304）。

## Acceptance criteria

- [ ] AC-1: configのattention weightが候補scoreへ反映される。
- [ ] AC-2: 旧person-gap / person-memory候補が削除される。
- [ ] AC-3: 旧attention実装が削除される。
- [ ] AC-4: testが通る。

## Tests

- FR-90: config / attention integration test。
- NFR-11: config unit test。
