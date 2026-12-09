---
created_at: 2026-12-09
status: done
type: change
plan: []
requirements: [NFR-13]
requires: agent
---

# 228 agent用と補助用のLLMモデルを分離する

## Background

OLLAMA_CHAT_MODELが1つだけで、Agent Coreと補助処理が同じmodel/thinkingを使っていた。
agentはkimi-k2.6:cloud / think low、補助はglm-5.3-flash / think falseを既定にする。

## Scope

- OLLAMA_AGENT_MODEL / OLLAMA_AGENT_THINK
- OLLAMA_AUX_MODEL
- AppConfigをagentChat / auxChatへ分離
- Agent Coreと補助モデルの呼び出し先を分離
- .env.sample / config test更新

## Acceptance criteria

- [x] AC-228-1: agent用モデルを設定できる。
- [x] AC-228-2: 補助用モデルを設定できる。
- [x] AC-228-3: agentはlow/true、補助はfalseで動く。
- [x] AC-228-4: 既存のOLLAMA_CHAT_MODELはフォールバックとして動く。
