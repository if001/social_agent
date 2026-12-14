---
created_at: 2026-12-15
status: done
type: change
plan: []
requirements: [FR-90, FR-94]
requires: agent
---

# 316 ContextLoaderのAttentionをContinuous Drive候補へ切り替える

## Background

ContextLoaderは旧person-gap / person-memory候補を使っている。
PersonKnowingProfileとContinuous Driveの候補生成ができたため、ContextLoaderの候補を切り替える。

## Dependencies

- 314
- 311

## Scope

- ContextLoaderでbuildContinuousDriveCandidatesを使う。
- personKnowingProfileとpersonBasicKnowledgeから候補を作る。
- subjectがないEventではconcern候補だけを生成する。
- integration testを追加する。

## Out of scope

- 旧rankAttentionCandidatesの削除。
- Attention weightのconfig化。
- person-depth labelの詳細生成。

## Acceptance criteria

- [x] AC-1: ContextのattentionCandidatesがContinuous Drive候補になる。
- [x] AC-2: name不足時にname-gapが最優先になる。
- [x] AC-3: subjectなしでもconcern候補を生成できる。
- [x] AC-4: testが通る。

## Tests

- FR-90 / NFR-11: context integration test。
