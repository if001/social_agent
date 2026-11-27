---
created_at: 2026-11-27
status: done
type: fix
plan: []
requirements: [NFR-8, NFR-11]
ui: []
requires: agent
---

# 111 共有test DBのDrizzle migration ledger不整合を復旧する

## Background

共有test DBには、Drizzle ledger上で適用済みの0053 / 0054が作る`conversation_goal_compositions` / `agent_states.mood_vector`が欠落していた。ledgerを戻して`db:migrate:test`を実行しても、Drizzleは最大適用位置より前のmigration穴を再実行せず、欠落objectを復元できないことを確認した。Drizzle管理下schema objectの直接DDLは禁止されたため、既存DBをin-placeで復旧する経路は採用できない。

## Dependencies

- #109 done

## Scope

- 新しい空の`*_test` DBを用意し、Drizzleの生成済みmigrationだけで現行schemaを構築する切替手順を定める。
- 新test DBへ切替後、`pnpm db:migrate:test`とintegration testが成功することを確認する。
- migration後、runtime roleへ`app` / `ext`の必要なDML・schema usage権限を付与する。これはschema objectのDDLではなく、新DBへのDCL bootstrapとして扱う。
- test DB以外を拒否し、通常Runtime URLをDDLに使わない。既存の破損test DBは直接schema修復も削除もしない。

## Out of scope

- clean replay不全が確認されない通常の生成済みDrizzle migration SQLの書換え
- 本番DBへのDDL又は既存データ移行
- test DBのDrizzle管理下schema objectを直接DDLで削除・作成・変更すること

## Acceptance criteria

- [x] AC-111-1：新しい`*_test` DBだけを対象に、Drizzle管理schemaを直接DDLで操作せず現行schemaを構築できる。
- [x] AC-111-2：新test DBで`pnpm db:migrate:test`が成功し、`concerns.focus`と`concerns.motive_kinds`を含む現行schemaになる。
- [x] AC-111-3：新test DBへの切替後、integration testが成功する。既存の破損test DBは削除・schema変更しない。

## Tests

- NFR-8：test DBのmigration ledgerと実schemaが一致する。
- NFR-11：復旧scriptは`*_test`以外の接続先を拒否する。

## 実装メモ

- 新しい`appdb_111_test`で全migrationを先頭から検証し、`0056_calm_patch.sql`が、過去SQLで一度も作成されない`app.g3_tasks.plan`をdropして失敗することを確認した。
- ユーザー承認のもと、生成済みmigrationを変更しない通常規則の限定例外として、0056を`DROP COLUMN IF EXISTS`へ修正した。既存DBでは適用済みmigrationを再実行せず、空DBではschemaの最終契約を変えずに履歴を再現できる。
- `pnpm db:migrate:test`で58 migrationを新DBへ適用し、`concerns.focus`と`concerns.motive_kinds`を確認した。`pnpm db:grant:test-runtime`後の`pnpm test:integration`は76 testsが成功した。
- `pnpm db:provision:test -- --database <name>_test --apply`は新規DBとpgvector基盤だけを用意し、app schema objectはDrizzle migrationだけが作成する。
