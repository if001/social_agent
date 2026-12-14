---
created_at: 2026-12-15
status: done
type: change
plan: []
requirements: [FR-90, NFR-11]
requires: agent
---

# 318 初期化時にself person_modelを作成する

## Background

self person_modelのtableとrepositoryは追加されたが、初期化scriptで作成していない。
そのため、self person modelを使う移行の前提が整っていない。

## Dependencies

- 300
- 306

## Scope

- initializeAgentでself person_modelを作成する。
- 現在の初期Self設定からcharacterとvaluesを初期化する。
- overwriteConfiguredSelfでself aspectsを更新する。
- resetRuntimeでもself aspectsを更新する。
- 初期化に失敗した場合、self person modelが存在しない状態にしない。
- integration testを追加する。

## Out of scope

- currentSelfの置換（301）。
- config/initial-selfの新形式（301）。
- old self columnの削除（301）。

## Acceptance criteria

- [x] AC-1: initializeAgentでself person_modelが作成される。
- [x] AC-2: self aspectsにcharacterとvaluesが入る。
- [x] AC-3: overwriteConfiguredSelfでaspectsが更新される。
- [x] AC-4: resetRuntimeでもself aspectsが更新される。
- [x] AC-5: testが通る。

## Tests

- FR-90 / NFR-11: initialization integration test。
