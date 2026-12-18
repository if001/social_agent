---
created_at: 2026-12-18
status: doing
type: fix
plan: []
requirements: []
requires: agent
---

# 358 Commitment削除のmigrationをgenerated SQLへ戻し、データ削除をscriptへ分離する

## Background

0093_known_amphibian.sqlはdrizzle-kit generateで作成したが、self_change_records.field='commitments'を削除するDELETEを手作業で追加していた。SQL migrationの直接編集は禁止されている。データ削除はdry-run既定のdata migration scriptへ分離する。

## Scope

- 0093をdrizzle-kit generateの出力だけにする。
- `self_change_records.field='commitments'`を削除するdry-run / apply scriptを追加する。
- migration前にscriptを実行する順序を記録する。
- testを実行する。

## Out of scope

- other fieldのdata cleanup。
- migration実行順序の自動化。

## Acceptance criteria

- [ ] AC-1: 0093_known_amphibian.sqlが生成SQLだけである。
- [ ] AC-2: Commitment監査recordを削除するscriptがdry-run既定で動作する。
- [ ] AC-3: testが通る。
