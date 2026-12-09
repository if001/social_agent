---
created_at: 2026-12-09
status: done
type: change
plan: []
requirements: [FR-13]
requires: agent
---

# 230 Agent Core promptへ直近会話historiesを追加する

## Background

Eventモデルではuser/assistantが交互にならない。
recentExperiencesは内部判断用で、promptには含まれず、
直近の会話内容がAgent Coreへ渡っていなかった。

## Scope

- HistoryMessageSchema（role/content/occurredAt）を追加
- AgentCoreInput / prompt viewへhistoriesを追加
- ContextLoaderで直近EventとActionからhistoriesを構築
- Tool結果はhistoriesへ含めない
- ContextBuilderで件数・文字数を制限
- prompt / tests更新

## Acceptance criteria

- [x] AC-230-1: user/peer/assistantの履歴がviewに入る。
- [x] AC-230-2: assistantのみの履歴を許容する。
- [x] AC-230-3: Tool履歴を含めない。
- [x] AC-230-4: 現在Eventを履歴へ重複させない。
