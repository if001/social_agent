---
created_at: 2026-12-10
status: done
type: change
plan: []
requirements: [FR-13]
requires: agent
---

# 242 Agent Coreのsystem promptとevent skillを手続き型へ作り直す

## Background

Desire Selector導入とrespond中心方針を反映し、system promptとAgent Core skillを
入力優先順位・Tool chain・Actionの手続きだけに整理する。

## Scope

- system promptを全面書き換え
- 入力の優先順位とConcern/Desireの関係を明記
- Tool選択と停止条件を明記
- Actionをrespond中心に統一
- idle/user/social/concern/scheduled/prediction skillを簡素化
- no-external-action選択指示を削除
- 古いprompt testを新しい手続きtestへ置換

## Acceptance criteria

- [x] AC-242-1: promptが入力優先順位と手続きを持つ。
- [x] AC-242-2: respond中心のAction方針である。
- [x] AC-242-3: event skillがevent固有の差分だけを持つ。
- [x] AC-242-4: 全unit testが通る。
