---
created_at: 2026-12-10
status: done
type: docs
plan: []
requirements: [FR-43]
requires: agent
---

# 238 Desire Selector導入に合わせてドキュメントを更新する

## Background

Issue 237でDesire Selectorを導入し、previousDesireを削除した。
一次ドキュメントと設計・テスト方針を現在の実装へ合わせる。

## Scope

- Desire Selectorの位置づけを実装設計・概念設計へ反映
- Agent CoreはAction/Feelingのみ返すことを明記
- previousDesireの記述を削除
- REQUIREMENTS / ARCHITECTURE / AGENT_MOTIVATION_MODEL / TEST_STRATEGYを更新

## Acceptance criteria

- [x] AC-238-1: previousDesireの記述がない。
- [x] AC-238-2: Gate後Desire Selectorの流れが記載される。
- [x] AC-238-3: Agent Coreの出力契約がAction/Feelingになる。
