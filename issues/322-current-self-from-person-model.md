---
created_at: 2026-12-15
status: done
type: change
plan: []
requirements: [FR-90, FR-94, NFR-11]
requires: agent
---

# 322 currentSelfのcharacter / valuesをself person_modelから読む

## Background

self person_modelは初期化・Reflectionで更新されるが、ContextLoaderのcurrentSelfは旧agent_states / agentsから読んでいる。

## Dependencies

- 318
- 319

## Scope

- ContextLoaderでself person_modelを読み込む。
- characterをcurrentSelf.disposition、valuesをcurrentSelf.selfStoryへ反映する。
- aspectがない場合は旧fieldへfallbackする。
- integration testを追加する。

## Out of scope

- currentSelfのfield名変更（301）。
- old column / configの削除（301）。
- identityの削除（301）。

## Acceptance criteria

- [x] AC-1: self person_modelのcharacterがcurrentSelf.dispositionへ入る。
- [x] AC-2: self person_modelのvaluesがcurrentSelf.selfStoryへ入る。
- [x] AC-3: aspectがない場合は旧fieldを使う。
- [x] AC-4: testが通る。

## Tests

- FR-90 / NFR-11: context integration test。
