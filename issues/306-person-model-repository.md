---
created_at: 2026-12-14
status: done
type: change
plan: []
requirements: [FR-90, FR-94, NFR-11]
requires: agent
---

# 306 PersonModelRepositoryとsubject validationを実装する

## Background

person_modelsのtableと型は追加されたが、self / other person modelを読み書きするrepositoryがない。
また、subject_idはFKにできないためapplication validationが必要である。

## Dependencies

- 300
- 305

## Scope

- PostgresPersonModelRepositoryを実装する。
- find / list / upsertを実装する。
- aspectの部分更新と削除を実装する。
- person_models.versionを更新する。
- subject_idをuser-mainまたはagents.idでvalidateする。
- integration testを追加する。

## Out of scope

- currentSelf / Reflection / Agent Coreの置換。
- 初期化scriptからのself person model作成。

## Acceptance criteria

- [x] AC-1: self / other person modelをfindできる。
- [x] AC-2: aspectsを部分更新できる。
- [x] AC-3: removeでaspectを削除できる。
- [x] AC-4: versionが更新される。
- [x] AC-5: 不正なsubject_idを拒否する。

## Tests

- FR-90 / FR-94: repository integration test。
- NFR-11: subject validation test。
