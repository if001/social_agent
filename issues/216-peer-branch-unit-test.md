---
created_at: 2026-12-09
status: done
type: test
plan: []
requirements: [FR-94, FR-125]
requires: agent
---

# 216 peer会話branch判定を純粋関数として単体testする

## Background

A/B/C/Dの分岐判定がAgentRuntimeと永続化に埋め込まれており、
小さい単位で仕様を確認しづらかった。branch判定を純粋関数へ分離し、
A-B開始、B継続、C拒否、Dのcapacity、同一pairの複数active拒否をtestする。

## Scope

- `decidePeerConversationBranch` を追加
- AgentRuntimeから利用
- 7ケースのunit test
- DBを使うintegration branch testを追加

## Acceptance criteria

- [x] AC-216-1: A-B開始、B継続をtestする。
- [x] AC-216-2: C/Dの同一pair分岐をtestする。
- [x] AC-216-3: active上限と別pairの開始をtestする。
- [x] AC-216-4: DB integration testが通る。
