---
created_at: 2026-12-09
status: done
type: bug
plan: []
requirements: [FR-125]
requires: agent
---

# 217 PEER_CONVERSATION_MAX_ACTIVE のactive countをAgent単位・peer限定にする

## Background

PEER_CONVERSATION_MAX_ACTIVE はbot-bot会話の上限だが、
`activePeerConversationCount` がagentIdで絞られておらず、
他Agentのpeer会話まで数えていた。
user-bot会話をpeer上限へ混入させないこともtestで固定する。

## Scope

- `activePeerConversationCount(agentId)` に変更
- `counterpart_subject_id LIKE 'agent:%'` のみ数える
- user-botのactiveがpeer上限へ影響しないtestを追加
- substrateの表示をpeer限定と明記

## Acceptance criteria

- [x] AC-217-1: user-bot会話はpeer上限に数えない。
- [x] AC-217-2: 他Agentのpeer会話を数えない。
- [x] AC-217-3: DB integration testが通る。
