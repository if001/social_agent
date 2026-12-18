---
created_at: 2026-12-18
status: done
type: change
plan: []
requirements: [FR-6, FR-7, FR-42, FR-43, FR-87, NFR-12]
requires: agent
---

# 357 Commitmentを削除する

## Background

Commitmentはperson_modelのvalues / stance、Memory、Concern、Scheduled Taskと役割が重なり、独立した保存領域を持つ必要がないと判断した。既存Commitmentは移行せず削除し、agent_states.commitments列も削除する。約束はMemory、続けたい関係はperson_model、進行中の義務はConcernで扱う。motiveKindのcommitmentは「守りたい」方向として残す。

## Scope

- CurrentSelf / persistence / config / skills / promptsからCommitmentsを削除する。
- agent_states.commitments列を削除するmigrationを作成する。
- self_change_recordsのfield checkからcommitmentsを削除する。
- Debug UI、self_get、Reflection、Concern／Desireの入力からCommitmentsを削除する。
- 既存Commitmentデータは移行せず削除する。
- motiveKind commitmentは残す。
- testとRequirementsを更新する。

## Out of scope

- Memory、person_model、Concern、Scheduled Taskの仕組み変更。
- motiveKind commitmentの削除。

## Acceptance criteria

- [x] AC-1: CurrentSelfとagent_statesにcommitments fieldがない。
- [x] AC-2: skills、prompts、self_get、Debug UIがCommitmentsを参照しない。
- [x] AC-3: migrationがcommitments列とcheck制約を削除する。
- [x] AC-4: motiveKind commitmentは残る。
- [x] AC-5: testが通る。

## Tests

- unit / integration / system / evaluation / live fixturesの更新。
- migration test。


## 実装メモ

- `CurrentSelf`、`Self`、`PersistedSelf`、`AgentCoreInput`の`commitments`を削除した。
- `agent_states.commitments`列を削除し、`self_change_records`のfield checkからも削除するmigration 0093を作成した。
- 既存の`agent_states.commitments`データは列削除で消える。`self_change_records.field='commitments'`はdata migration scriptで削除する。
- migration前に`scripts/remove-commitment-change-records.ts --apply`を実行する。
- skills、prompts、Reflection、Concern／Desire入力、self_get、Debug UI、初期Self設定からCommitmentsを削除した。
- motiveKind `commitment`は残した。
- test DBへmigrationを適用し、unit 404件、integration 133件、system 81件、evaluation 10件が成功した。
- 本番DBへのmigrationは未適用。反映時に実行が必要。
