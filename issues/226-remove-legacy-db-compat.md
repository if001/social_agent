---
created_at: 2026-12-09
status: done
type: change
plan: []
requirements: [FR-25, FR-41]
requires: agent
---

# 226 旧データ・旧スキーマ互換処理を削除する

## Background

DBデータを削除して現在のbotを再稼働させたため、
旧データ・旧スキーマの互換reader、one-off migration、legacy tableを削除する。

## Scope

- Persisted Self / Concernの互換schemaを現行契約へ統一
- Experience Integrationの旧action / conversation正規化を削除
- Reflectionのincompatible stored input skipを削除
- 旧データ移行script / helper / testsを削除
- 旧signal tablesとstaging tableをdropするmigrationを追加
- 旧autonomous schedule kindを削除

## Acceptance criteria

- [x] AC-226-1: 旧データ互換readerがない。
- [x] AC-226-2: one-off旧データ移行scriptがない。
- [x] AC-226-3: 旧signal/staging tableをdropする。
- [x] AC-226-4: 現行データでtestが通る。
