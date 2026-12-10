---
created_at: 2026-12-10
status: done
type: change
plan: []
requirements: [FR-43]
requires: agent
---

# 245 Desire Selectorのpromptをレイヤー手続きへ整理する

## Background

Desire Selectorのpromptが入力列挙と注意書きの寄せ集めで、
Event・Concern・Goal・histories・Self・Relationship・Moodを
どの順で読むかが明確でなかった。

## Scope

- Selector promptを入力層と手順に整理
- currentConcernを無理にEventへ結び付けない
- commitmentsの用途を明記
- 出力をfocus/intentionだけに限定

## Acceptance criteria

- [x] AC-245-1: 入力層が順序立てて記載される。
- [x] AC-245-2: 今回EventのDesireとして具体化する。
- [x] AC-245-3: 全testが通る。
