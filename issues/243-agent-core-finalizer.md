---
created_at: 2026-12-10
status: done
type: change
plan: []
requirements: [FR-13]
requires: agent
---

# 243 Agent Coreを決定済み入力の最終出力装置として整理する

## Background

Agent Coreに優先順位判断をさせる記述が残り、Desire Selectorとの重複判断に見えていた。
決定済みDesire/Policy、前提Context、現在の事実、制約を分け、
Agent CoreはTool chainとrespond/Feelingだけを決める出力装置とする。

## Scope

- system promptを「今回の決定 / 前提 / 現在の事実 / Agent Coreが決めること」へ変更
- 優先順位表と再決定を促す表現を削除
- Concern/Goal/Desireのレイヤー整理をnoteへ反映

## Acceptance criteria

- [x] AC-243-1: Agent CoreがDesireを再選択しない構造になる。
- [x] AC-243-2: 決定済み入力と実行Contextが分離される。
- [x] AC-243-3: Tool chain/respond/Feelingの責務が明確になる。
- [x] AC-243-4: unit testが通る。
