---
created_at: 2026-12-08
status: done
type: change
plan: []
requirements: [FR-3, FR-90]
requires: agent
---

# 202 Agent Core PromptView を Zod schema 化し prompt / skill と照合する

## Background

AgentCoreInput と実際の ModelView が分離しており、
prompt / skill が model view にない概念を参照していた。
実際の ModelView builder を Zod schema 化し、用語の有無を test で確認する。

## Scope

- `AgentCorePromptViewSchema` を追加
- `buildAgentCorePromptView` を追加
- Harness を builder 経由へ変更
- `古いGoal` など model view にない用語を prompt / skill から除去
- Tool result modelView に occurredAt を追加
- contract test を追加

## Acceptance criteria

- [x] AC-202-1: ModelView が Zod schema で検証される。
- [x] AC-202-2: prompt / skill の用語と実 view を照合する test がある。
- [x] AC-202-3: `古いGoal` が prompt / skill に残っていない。
- [x] AC-202-4: 既存 test が通る。
