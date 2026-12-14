---
created_at: 2026-12-15
status: doing
type: change
plan: []
requirements: [FR-90, NFR-11]
requires: agent
---

# 319 ReflectionのSelf更新でself person_modelを同期する

## Background

self person_modelは初期化時だけ作られ、ReflectionのSelf更新で同期されない。
そのため、自己理解の更新後もperson_modelが古い内容のままになる。

## Dependencies

- 318

## Scope

- self-mood ReflectionでSelfが更新された場合、self person_modelのcharacter / valuesを更新する。
- agent_statesとagentsの更新とperson_model更新を同一transactionで行う。
- integration testを追加する。

## Out of scope

- currentSelfのperson_model参照への置換（301）。
- old self columnの削除（301）。

## Acceptance criteria

- [ ] AC-1: Self更新でcharacterが更新される。
- [ ] AC-2: Self更新でvaluesが更新される。
- [ ] AC-3: 更新が同じtransactionで保存される。
- [ ] AC-4: testが通る。

## Tests

- FR-90 / NFR-11: reflection self update integration test。
