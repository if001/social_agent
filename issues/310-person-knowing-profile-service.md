---
created_at: 2026-12-15
status: done
type: change
plan: []
requirements: [FR-90, FR-94, NFR-11]
requires: agent
---

# 310 PersonKnowingProfileをDBから計算するserviceを追加する

## Background

PersonKnowingProfileの計算関数とperson_models / cluster repositoryはできたが、
DBのPersonBasicKnowledge / clusters / person_modelからprofileを読み込むserviceがない。

## Dependencies

- 300
- 305
- 306
- 307
- 308

## Scope

- PostgresPersonKnowingProfileServiceを追加する。
- PersonBasicKnowledgeの未保存fieldをunknownとして補完する。
- person_models / topic clustersを読み込む。
- selfはprofile対象外としてundefinedを返す。
- integration testを追加する。

## Out of scope

- Attention候補。
- Memory保存時のcluster更新。
- Debug UI。

## Acceptance criteria

- [x] AC-1: 他者のprofileをDBから計算できる。
- [x] AC-2: 未保存のPersonBasic fieldをunknownとして扱う。
- [x] AC-3: selfはundefinedになる。
- [x] AC-4: testが通る。

## Tests

- FR-90 / NFR-11: profile service integration test。
