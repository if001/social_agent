---
created_at: 2026-12-09
status: done
type: change
plan: []
requirements: [FR-25]
requires: agent
---

# 227 旧テーブルdrop migrationをdrizzle generateで作り直す

## Background

手動で追加した0078 migrationを削除し、schema diffから
drizzle-kit generateでmigrationとsnapshotを生成する。

## Scope

- 手動0078 SQL/journal entryを削除
- schemaから削除済みの旧signal tablesをgenerate
- snapshotを生成
- test DBへ適用して検証

## Acceptance criteria

- [x] AC-227-1: migrationがgenerate製である。
- [x] AC-227-2: snapshotが存在する。
- [x] AC-227-3: test DBへ適用できる。
- [x] AC-227-4: 関連testが通る。
