---
created_at: 2026-12-10
status: done
type: change
plan: []
requirements: [FR-122]
requires: agent
---

# 255 Agent CoreとConcern生成の入出力説明を補う

## Background

Agent Coreのconversation/historiesは入力にあるが用途が弱く、
limitsはprompt viewにないのにsystem promptに記載されていた。
Concern生成ではobservation/experience/triggerが入力説明・手順で不足していた。

## Scope

- Agent Core promptへconversation/historiesの利用方法を追加
- limitsをprompt入力から削除（Runtime管理）
- Concern input guideへobservation/experienceを追加
- triggerの意味とfocus選択への影響を追加
- 関連testを更新

## Acceptance criteria

- [x] AC-255-1: conversation/historiesの用途が明記される。
- [x] AC-255-2: Concern生成でobservation/experience/triggerを使う。
- [x] AC-255-3: 全testが通る。
