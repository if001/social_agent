---
created_at: 2026-12-12
status: done
type: change
plan: []
requirements: [FR-94, FR-125, NFR-12, 追加]
requires: agent
---

# 287 Conversation Goal / modeを削除し、Conversationをactive/inactiveの文脈へ整理する

起点: [ConversationとConcernのレイヤー整理](../docs/work/notes/2026-12-12-conversation-concern-layers.md)

## Background

Conversation Goalとmodeは、ConcernとDesireの間で会話の目的・方向を重複して持っていた。
Goalが抽象化・固定化すると、会話の話題がEventのDesireで自由に選べず、LifecycleもGoal達成で終了しにくい。
Conversationを複数Eventを束ねる並行文脈とし、statusをactive/inactiveの実行制御だけに整理する。

## Dependencies

なし。

## Scope

- Conversation Goal/modeをDomain、prompt、Runtime、Persistenceから削除
- ConversationGoalComposer、ConversationLifecycle、関連prompt/tableを削除
- Conversation statusをactive/inactiveへ変更
- active数・same-peer active数・maxTurns・TTLを維持
- inactive Conversationへの返信は応答せず、新しいConversationも開始しない
- 同じConcernの話題は、独立した新しいEventから新しいConversationとして開始できる
- Debug UI、Requirements、実装設計、migration、testを更新

## Out of scope

- Concernのclose判定
- Gate（ObservationGate / PeerInitiationGate / IdleConversationGate）の削除
- active上限値の変更
- 過去Conversationの意味的な再分類

## 差分

| 種別 | ID | 内容 | 文書 |
|---|---|---|---|
| REMOVED | FR-94のGoal/mode | Conversation Goal Composer、Goal/mode、Goal Composition | docs/D2/REQUIREMENTS.md |
| MODIFIED | FR-125 | completed/abandonedを廃止し、active/inactiveへ変更 | docs/D2/REQUIREMENTS.md |
| REMOVED | ConversationGoal | Conversation Goal/mode schemas and prompts | spec/personal-agent-implementation-design-v2.md |

## 影響範囲

検索語: `Conversation Goal`, `conversation.goal`, `conversation.mode`, `ConversationGoalComposer`, `ConversationLifecycle`, `conversation_goal_compositions`, `completed`, `abandoned`, `turn_limit`

| 場所 | 内容 | 対応 |
|---|---|---|
| src/application/conversation-goal.ts | Goal Composer | 削除 |
| src/application/conversation-lifecycle.ts | Lifecycle | 削除 |
| src/infrastructure/agent/conversation-goal-model.ts | Goal prompt | 削除 |
| src/infrastructure/agent/conversation-lifecycle-model.ts | Lifecycle prompt | 削除 |
| src/application/agent-runtime.ts | Goal/mode解決、Composer、Lifecycle、candidate | 更新 |
| src/domain/contracts.ts | ConversationMode / AgentCoreInput.conversation | 更新 |
| src/infrastructure/persistence/schema.ts | goal/mode/status/table | 更新 |
| src/infrastructure/persistence/event-transaction.ts | Conversation保存 | 更新 |
| src/infrastructure/persistence/postgres-runtime-persistence.ts | Goal/mode解決、status遷移 | 更新 |
| src/infrastructure/persistence/postgres-agent-context-loader.ts | Goal/mode入力 | 更新 |
| src/infrastructure/agent/desire-selector-model.ts | Goal/mode prompt/payload | 更新 |
| src/infrastructure/agent/deep-agent-prompt.ts | Goal/mode prompt | 更新 |
| src/infrastructure/agent/deep-agent-harness.ts | Goal/mode prompt view | 更新 |
| src/infrastructure/agent/experience-integration-harness.ts | Goal/mode記録 | 更新 |
| src/debug-ui/* | Goal/mode/Composition/完了理由表示 | 更新 |
| tests/** | Goal/mode/Lifecycle/status | 更新 |

## Implementation notes

- 既存rowはmigrationで`status='inactive'`へ寄せ、goal/modeはdropする。
- Conversationは最初の外部発話commit時に、thread/participants/statusのみで作成する。
- `active`は進行中・active枠を消費・返信可能条件の対象、`inactive`は返信不可・枠を解放とする。
- inactiveへの返信はno-externalで終了し、新規Conversationを作らない。
- 同じConcernの再開は、新しいroot/idle Eventからの独立Conversationに限る。
- Gateは残す。

## Acceptance criteria

- [x] Conversation Goal/modeがDomain・prompt・Runtime・DBから消えている。
- [x] ConversationGoalComposer/Lifecycleと専用prompt/tableが削除されている。
- [x] Conversation statusがactive/inactiveだけになる。
- [x] active上限とsame-peer上限が維持される。
- [x] maxTurns/TTLでinactiveになる。
- [x] inactiveへの返信は応答せず、新規Conversationも作らない。
- [x] Debug UIにGoal/mode/Composition/完了理由が出ない。
- [x] Requirements/実装設計/design noteが整合する。
- [x] 全unit/system/integration testが通る。
- [x] 差分が正の文書へ反映され、上流反映が完了している。

## Tests

- FR-94: Goal Composerなしで新規Conversationが作られる
- FR-125: active/inactiveの上限と遷移
- FR-125: inactiveへの返信がno-externalになる
- NFR-12: Debug UIからGoal/modeが消える
