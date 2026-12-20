---
created_at: 2026-12-20
status: done
type: bug
plan: []
requirements: [FR-9, FR-41, FR-129]
requires: agent
---

# 386 Self/SelfChange Reflectionのprompt・skill・schemaを一致させる

起点: [再レビュー](../docs/work/reviews/2026-12-20-emotion-motivation-implementation-review-2.md) H3

## Background

`targetedReflectionSystemPrompt`は全Reflection targetに`reflection-${target}`のskill読込を要求するが、`reflection-self-change` skillが存在しない。Self promptは入力を`currentSelf`と書くが、実入力は`self`。Self repair promptは`evidenceMemoryIds`を要求するが、`SelfReflectorOutputSchema`は`self`だけを持つ。SelfChange targetではskill読込が失敗し、Self targetはrepairがschema不一致を起こす。

## Scope

- SelfChange用の実在skillを追加するか、Self/SelfChangeのpromptを既存skillと一致させる。
- Self Reflection promptの入力を`self`へ統一する。
- Self repair promptを`SelfReflectorOutputSchema`に一致させ、`evidenceMemoryIds`を要求しない。
- SelfChange promptの入力（stateChanges、self、concerns、substrate）と出力（selfChangeの4 field）をskill/schemaと一致させる。
- testと設計メモを更新する。

## Out of scope

- Self/SelfChangeの出力schema自体の変更。
- ReflectionのEvent選択・Memory保存規則の変更。
- SelfChangeの報酬・評価モデル。

## Implementation notes

- SelfChangeは`G_t`の更新経路であり、現在のcharacter等の言い換えを出力しない。
- Self Reflectionの出力は`self`だけ。repairでも同じschemaだけを要求する。
- 共通promptがtarget別skill名を生成するなら、全targetに実在するskillを用意するか、skillを持たないtargetだけ分岐する。
- 入力名はprompt・skill・schemaで統一する。

## Acceptance criteria

- [x] AC-1: SelfChange targetのskill読込が成功する実装になっている。
- [x] AC-2: Self Reflection promptの入力名が`self`で統一される。
- [x] AC-3: Self repair promptが`SelfReflectorOutputSchema`と一致する。
- [x] AC-4: SelfChange prompt/skillの入力と出力がschemaと一致する。
- [x] AC-5: testと設計メモが更新される。

## Tests

- FR-41: Self targetのsystem promptとrepair promptがschemaに適合する。
- FR-129: SelfChange target用のskill/promptが存在し、読み取り可能である。

## 実装メモ

- `reflection-self-change` skillを追加し、SelfChange promptからskill_readする。
- Self promptの入力を`self`へ統一し、repairを`self`だけのschemaに合わせた。
- SelfChange promptの文字数制限をschema上限内にした。
- 共通repair文の空配列要求を廃止した。
- レビュー記録: [2026-12-20-issue-386](../docs/work/reviews/2026-12-20-issue-386.md)
