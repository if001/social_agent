---
created_at: 2026-12-11
status: done
type: change
plan: []
requirements: [FR-130]
requires: agent
---

# 278 substrateの連続性を自然言語で表す

## Background

substrateViewがModel=llm、Memory=postgres、knowledgeを表示していたが、
Agentの自己理解には実装詳細が不要で、交換可能性の意味も伝わっていなかった。

## Scope

- StaticSubstrateProfileへcontinuity文を追加
- substrateViewからModel/Memory store/knowledgeの重複表示を削除
- 器・Model・Memory・Toolの連続性を自然言語で表示
- testを更新

## Acceptance criteria

- [x] 連続性が自然言語で表示される。
- [x] 実装詳細の重複表示を削除する。
- [x] 対象testが通る。
