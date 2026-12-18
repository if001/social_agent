---
created_at: 2026-12-18
status: done
type: fix
plan: []
requirements: [FR-97]
requires: agent
---

# 362 Desire Selector promptのRelationship表記を入力fieldへ合わせる

## Background

Desire Selectorのpromptは`otherPersonModelsのRelationship`、`selfのvalues / stance / boundaries`と書いていた。入力に独立した`relationship` fieldはなく、`self`にも`stance`は含まれない。入力にあるのは`otherPersonModels`と、`self`のcharacter / values / communicationStyle / boundariesである。

## Scope

- promptのRelationshipを`otherPersonModels`へ合わせる。
- 入力にない`self.stance`参照を削除する。
- Requirementとtestを更新する。

## Out of scope

- `CurrentSelf`へ`stance`を追加すること。
- `otherPersonModels`の内容変更。

## Acceptance criteria

- [x] AC-1: promptが入力にある`otherPersonModels`だけを参照する。
- [x] AC-2: promptが入力にない`self.stance`を参照しない。
- [x] AC-3: testが通る。

## Tests

- FR-97: Desire Selector prompt test。


## 実装メモ

- promptのRelationship参照を`otherPersonModels`へ置き換えた。
- 入力にない`self.stance`参照を削除した。
- Desire Selector prompt testが成功した。
- `Relationship`は独立した入力fieldではなく、`otherPersonModels`が対応する概念である。
