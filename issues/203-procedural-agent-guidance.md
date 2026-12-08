---
created_at: 2026-12-08
status: done
type: change
plan: []
requirements: [FR-3, FR-12, FR-43, FR-90]
requires: agent
---

# 203 Agent 指示を手続き型に寄せ、Context / Tool / prompt を整合させる

## Background

system prompt / skill に「必要な時」「必要なら」が多く、
Agent が知り得ない用語や ModelView にない情報を参照していた。
手続き型の条件と実在する Context / Tool 結果に揃える。

## Scope

- 判断順を system prompt に追加
- event.kind を PromptView で必須化
- currentConcern / conversation / recentView.lastFeeling の用語を明示
- self_get の表示名を prompt / skill に合わせる
- relationship_search は user 専用、peer は interaction_context_get
- previous_desire_get に occurredAt / fromDifferentConcern を追加
- self_change_search / substrate_get / previous_desire_get の利用条件を明文化
- contract test を更新

## Acceptance criteria

- [x] AC-203-1: prompt / skill が観測可能な条件でTool利用を指示する。
- [x] AC-203-2: ModelView と prompt の用語が一致する。
- [x] AC-203-3: Agent が知り得ない「古いGoal」を参照しない。
- [x] AC-203-4: 関連 test が通る。
