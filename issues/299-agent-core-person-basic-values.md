---
created_at: 2026-12-14
status: done
type: change
plan: []
requirements: [FR-90, FR-94, NFR-12]
requires: agent
---

# 299 Agent CoreでPersonBasicKnowledgeのknown valueを使う

## Background

PersonBasicKnowledgeにvalueを保存したが、Agent Coreのprompt viewには渡っていなかった。
そのため、保存した呼び名で相手を呼ぶ、仕事に関連した話題を選ぶことができなかった。

## Scope

- AgentCorePromptViewへpersonBasicValuesを追加
- known valueだけを渡し、coverage / askPolicyは渡さない
- Agent Core promptとresponse skillへ利用規則を追加
- Desire Selector promptでknown valueを話題選択に使えるよう更新
- test/docs更新

## Acceptance criteria

- [x] callNameのknown valueがAgent Coreへ渡る。
- [x] occupation / affiliation / locationを自然な話題に使える。
- [x] coverage / askPolicyはAgent Coreへ渡らない。
- [x] testが通る。
