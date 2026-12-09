---
created_at: 2026-12-09
status: done
type: change
plan: []
requirements: [FR-13]
requires: agent
---

# 231 recentExperiencesを廃止しGateへsummary取得を移す

## Background

Agent Core promptは`histories`で直近会話を渡すようになった。
`recentExperiences`はpromptに含まれず、Gateのsummary取得と
Memory重複排除にだけ残っていた。Gateの責務を集中し、旧経路を削除する。

## Dependencies

- `issues/230-agent-histories.md`

## Scope

- AgentCoreInput / ContextBuilder / Loaderから`recentExperiences`を削除
- `RecentExperience`関連schema・生成logicを削除
- IdleConversationGate / PeerInitiationGateへRecentSummaryReaderを注入
- Gateが直近4件のsummaryを取得してLLMへ渡す
- 関連test / docsを更新

## Out of scope

- Gateがresumable Conversation自体を取得する変更（今回はsummary取得まで）
- spec一次ドキュメントの変更（必要なら別Issue）

## Implementation notes

- Readerはrepository interfaceとして注入し、Gate内で取得する
- Tool履歴はsummaryへ含めない
- 現在Eventはsummary取得から除外する

## Acceptance criteria

- [x] AC-231-1: AgentCoreInputからrecentExperiencesが消える。
- [x] AC-231-2: 両Gateが4件のsummaryを自分で取得する。
- [x] AC-231-3: ContextBuilderに旧recentExperiences logicが残らない。
- [x] AC-231-4: 関連testが通る。

## Tests

- FR-13: historiesとGate summaryが現在Eventを重複して含まない
