---
created_at: 2026-12-18
status: done
type: docs
plan: []
requirements: []
requires: agent
---

# 356 identity・Relationship・Valuesをperson_modelの表現として文書化する

## Background

現行実装では`identity`、`disposition`、`selfStory`、`relationships`を独立フィールドとして持たない。自己認識は自分に対する`person_model`、Relationshipは相手に対する`person_model`、Valuesはperson_modelのaspectとして扱う。現行ドキュメントに旧フィールド名が残っていた。

## Scope

- 現行仕様の用語にperson_modelの対応を追加する。
- 現行Self / Stateの説明を実装に合わせる。
- 現行仕様の評価・要件・図から旧フィールド名を外す。
- 一次仕様には現行モデルへの注記を追加する。
- Commitmentの再整理は別に行う。

## Out of scope

- Commitmentの定義変更。
- 実装変更。
- 過去のnoteの全面書き換え。

## Acceptance criteria

- [x] AC-1: 現行仕様にself person_model、other person_model、values aspectの対応がある。
- [x] AC-2: Current Self / Current Stateの記述が現行実装と一致する。
- [x] AC-3: 一次仕様に旧フィールドの扱いが注記されている。

## Tests

- Documentation review。


## 実装メモ

- `docs/D2/REQUIREMENTS.md`へperson_model、Current Self、Current State、Valuesの対応を追加した。
- self person_modelを自己認識、other person_modelをRelationship、values aspectをValuesとして整理した。
- REQUIREMENTS、ARCHITECTURE、AGENT_MOTIVATION_MODEL、AGENT_EVENT_AND_EXPERIENCE_OVERVIEWの旧field名を更新した。
- primary specの2文書に、旧fieldを独立fieldとして持たない注記を追加した。
- commitmentの定義と役割はこのIssueでは変更していない。
