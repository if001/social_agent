---
created_at: 2026-12-15
status: doing
type: change
plan: []
requirements: [FR-90, FR-94, NFR-11]
requires: agent
---

# 325 Self reflectionをaspect更新へ移行する

## Background

324でcurrentSelfのshapeを変更した後も、ReflectionInput / SelfMood / SelfChange、
 Observation Gate Context、Concern Creation、self_getは旧Self shapeを参照している。

## Dependencies

- 324

## Scope

- PersistedSelfSchema / SelfSchema / ReflectionInput.selfを新shapeへ変更する。
- self-mood Reflectionの出力とcommitをself aspect更新へ移行する。
- SelfChangeの入力を新shapeへ変更する。
- Observation Gate Context、Concern Creation、agent-context-toolsのself取得をself person_modelから行う。
- Reflection / Gate / Concern Creation / self_getのself読み取りをperson_modelから行う。
- 初期化時の旧DB column書き込みと旧DB column削除は326へ送る。

## Out of scope

- config v2 / 旧DB column削除（326）。
- other person_model（327）。
- Debug UIのself表示（332）。

## Acceptance criteria

- [ ] AC-1: ReflectionInput.selfがcharacter / values / communicationStyle / boundaries / commitmentsを持つ。
- [ ] AC-2: self-mood Reflectionがself person_model aspectsを更新する。
- [ ] AC-3: SelfChange / Observation Gate / Concern Creationが新Self shapeで動作する。
- [ ] AC-4: testが通る。

## Tests

- FR-90 / FR-94: Reflection / Gate / Concern integration test。
