---
created_at: 2026-12-09
status: done
type: change
plan: []
requirements: [FR-13]
requires: agent
---

# 232 GateがConversation候補とactive peerを取得する

## Background

IdleConversationGate/PeerInitiationGateの判断材料の取得がAgentRuntimeに残っていた。
Gateを「必要データ取得→LLM→結果返却」の責務へ集中する。

## Scope

- GateConversationReader interface
- IdleConversationGateがresumable conversations/active peer IDsを取得
- PeerInitiationGateがactive peer IDsを取得
- AgentRuntimeから候補取得・view構築を削除
- bot compositionでpersistenceをreaderとして注入

## Acceptance criteria

- [x] AC-232-1: Gate内でresumable conversationsを取得する。
- [x] AC-232-2: Gate内でactive peerを除外する。
- [x] AC-232-3: Runtimeは決定結果だけを適用する。
- [x] AC-232-4: 関連testが通る。
