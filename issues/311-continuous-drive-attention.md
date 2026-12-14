---
created_at: 2026-12-15
status: done
type: change
plan: []
requirements: [FR-90, FR-94]
requires: agent
---

# 311 Continuous DriveのAttention候補を生成する

## Background

Continuous Driveのscoreは計算できるが、Attention候補のkind / label / reasonへ変換する処理がない。

## Dependencies

- 308
- 309

## Scope

- name-gap / basic-gap / person-depth / concern候補を生成する。
- score順に上位3件へ絞る。
- AttentionCandidateSchemaへ新しいkindを追加する。
- unit testを追加する。

## Out of scope

- Memory保存とcluster更新（303）。
- Context Loader / Desire Selectorへの接続（303）。
- 旧person-gap / person-memory候補の削除（303）。

## Acceptance criteria

- [x] AC-1: name不足時にname-gapが生成される。
- [x] AC-2: 基本情報不足時にbasic-gapが生成される。
- [x] AC-3: person-depth候補とconcern候補を生成できる。
- [x] AC-4: 上位3件に絞られる。
- [x] AC-5: testが通る。

## Tests

- FR-90 / FR-94: Continuous Drive Attention unit test。
