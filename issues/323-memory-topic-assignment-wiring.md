---
created_at: 2026-12-15
status: done
type: change
plan: []
requirements: [FR-90, NFR-11]
requires: agent
---

# 323 Memory topic assignmentをExperience Integrationへ接続する

## Background

topic assignment serviceはあるが、Memory保存後に呼ばれていない。
そのため、実運用でtopic clusterが作られない。

## Dependencies

- 313

## Scope

- Experience IntegrationのMemory保存後に、保存されたMemoryをtopic clusterへassignする。
- 未assignmentのready Memoryを再処理するassignPendingを追加する。
- memory:backfill後にassignPendingを実行する。
- assignment失敗でExperience Integrationの保存済みデータを失敗扱いにしない。
- integration testを追加する。

## Out of scope

- Memory更新時のassignment解除（303）。
- pending embeddingの除去（303）。
- 管理用scheduler（後続）。

## Acceptance criteria

- [x] AC-1: Experience Integrationで作成されたMemoryがclusterへassignされる。
- [x] AC-2: assignPendingが未assignmentのready Memoryを処理できる。
- [x] AC-3: assignment失敗でMemory保存が失敗しない。
- [x] AC-4: testが通る。

## Tests

- FR-90 / NFR-11: integration test。
