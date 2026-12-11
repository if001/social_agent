---
created_at: 2026-12-11
status: done
type: change
plan: []
requirements: [FR-6, FR-42]
requires: agent
---

# 275 CommitmentのReflection生成・更新基準を具体化する

## Background

Commitmentの意味は設計に定義されていたが、Reflection self-mood skillは
「守るもの・続ける関係・譲らないこと」を再掲するだけで、
作成・更新・削除の判断基準がなかった。

## Scope

- reflection-self-mood skillへ入力・Self出力条件・Commitment定義・作成/更新/削除条件を追加
- self-mood system promptへ入力境界を追加
- Requirements/実装設計へCommitment生成・更新条件を追加
- testを追加

## Acceptance criteria

- [x] Commitmentにするもの/しないものが明確。
- [x] 作成・更新・削除条件が明確。
- [x] 単発経験では変更しない。
- [x] 全testが通る。
