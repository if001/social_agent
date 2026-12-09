---
created_at: 2026-12-09
status: done
type: change
plan: []
requirements: [FR-13]
requires: agent
---

# 234 Desire intentionの英語enumを明示する

## Background

Agent Core構造化出力でintentionがenum不一致になった。
enum値は英語だが、descriptionが日本語ラベルだったため、
モデルが日本語やAction名を返す余地があった。

## Scope

- DesireIntentionSchemaのdescriptionへ英語enum値を明示
- AgentCoreFlatOutputSchema / system promptの説明を英語値へ統一
- prompt長を既存上限内に保つ

## Acceptance criteria

- [x] AC-234-1: intentionは英語値のみと明示される。
- [x] AC-234-2: JSON Schemaのenumは英語値のまま。
- [x] AC-234-3: prompt長上限を超えない。
