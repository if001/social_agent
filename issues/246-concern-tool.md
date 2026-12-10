---
created_at: 2026-12-10
status: done
type: change
plan: []
requirements: [FR-13]
requires: agent
---

# 246 Agent CoreからConcern直接入力を外しconcern_getへ移す

## Background

DesireレイヤーでConcernとEventから今回の対象を確定するため、
Agent CoreへConcernの対象を直接渡すと対象の再選択余地が残る。
Agent Coreが必要とした場合だけconcern_getで取得する。

## Scope

- AgentCorePromptViewからcurrentConcernを削除
- system promptのConcern入力をconcern_getへ変更
- concern_get Toolを追加
- 関連test/doc update

## Acceptance criteria

- [x] AC-246-1: Agent Core初期viewにcurrentConcernがない。
- [x] AC-246-2: concern_getでactive Concernを取得できる。
- [x] AC-246-3: Desire Selectorは引き続きConcernを受け取る。
- [x] AC-246-4: 全testが通る。
