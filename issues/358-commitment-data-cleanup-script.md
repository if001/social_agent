---
created_at: 2026-12-18
status: done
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

- [x] AC-1: 0093_known_amphibian.sqlが生成SQLだけである。
- [x] AC-2: Commitment監査recordを削除するscriptがdry-run既定で動作する。
- [x] AC-3: testが通る。


## 実装メモ

- `drizzle-kit generate`で0093_known_amphibian.sqlを再生成し、手書きのDELETEを除去した。
- `self_change_records.field='commitments'`を削除するdry-run既定のscriptを追加した。
- test DBではscriptのdry-runとapplyが0件で終了することを確認した。
- 本番ではmigration実行前に`pnpm commitments:cleanup -- --apply`を実行する。
- test DBのmigration ledger hashを生成SQLのhashへ更新した。
