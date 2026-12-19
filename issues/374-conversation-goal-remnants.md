---
created_at: 2026-12-20
status: created
type: change
plan: []
requirements: [FR-90, FR-92, FR-94]
requires: agent
---

# 374 Conversation Goalの残存経路と文書を削除する

起点: [動機・感情・社会性・substrateのモデル](../docs/note/2026-12-19-motivation-emotion-sociality-model.md)

## Background

ConversationはGoalやmodeを持たない。しかしRuntime Persistenceの旧引数、Postgresの内部Conversation object、古いコメント、要件・設計・テスト文書にConversation Goalの記述が残っている。

## Dependencies

- [373](373-motivation-model-cleanup-and-docs.md)

## Scope

- RuntimePersistenceとPostgresRuntimePersistenceの`conversationGoal` / `conversationTransition`引数を削除する。
- PostgresのConversation生成objectから`goal` / `mode`を削除する。
- AgentRuntimeの呼び出しとInMemoryRuntimePersistenceの署名を揃える。
- Conversation Goalを参照するコメントを削除する。
- `docs/REQUIREMENTS.md`のFR-82、FR-92、FR-94、AC-27、AC-32、AC-33、`docs/ARCHITECTURE.md`のADR-21、ADR-26、`docs/TEST_STRATEGY.md`のGoal前提を更新する。
- Conversation Goalを前提とするtest名・fixture・Debug UI表示を更新する。

## Out of scope

- Conversationのthread、counterpart、turn、burst、cooldown、statusの削除。
- self-mood Reflection targetの改名。

## Implementation notes

- Goal Composer、Goal table、Goal lifecycleは持たない。
- Conversationの再開はthread、counterpart、turn、cooldown、statusだけで決める。
- 一次ドキュメント`spec/`の変更が必要な場合は承認を求める。
- 旧Goal引数は互換のため残さず削除する。

## Acceptance criteria

- [ ] AC-1: Runtime PersistenceのConversation Goal関連引数が削除される。
- [ ] AC-2: PostgresとInMemoryのConversation objectにgoal / modeがない。
- [ ] AC-3: Conversation Goalを参照する正の文書とtestが更新される。
- [ ] AC-4: Conversationの再開と継続のtestがGoalなしで通る。

## Tests

- FR-92: Idle Conversation GateはGoal / modeなしでresumeを決める。
- FR-94: Conversationの継続はthread / counterpart / turn / cooldown / statusだけで決まる。
