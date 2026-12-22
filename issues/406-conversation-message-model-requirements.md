---
created_at: 2026-12-22
status: done
type: change
plan: []
requirements: [FR-94, FR-125, FR-126, FR-127, NFR-12]
requires: agent
---

# 406 Conversation Messageモデル簡素化の要件・設計を反映する

## Background

[Conversation Messageモデルの簡素化](../docs/work/notes/2026-12-22-conversation-message-model-simplification.md)で、メッセージidentity、返信relation、Conversation所属、Agentごとの処理を分離し、`inbound` / `outbound`の方向概念を削除する方針を決めた。

現在の要件には、方向概念を前提にした記述、Agentごとのメッセージ複製、`outbound_turn_count`、最後の相手発話を条件とするIdle resumeなどが残っている。実装前に、正の文書とテストケースを新しいモデルへ合わせる。

## 差分

| 種別 | ID | 内容 | 文書 |
|---|---|---|---|
| MODIFIED | FR-94 | 送信方向の対応ではなく、メッセージIDと返信relationからConversationを解決する | docs/D2/REQUIREMENTS.md |
| MODIFIED | FR-125 | Conversationを2人の参与者の交互発言とし、root、途中分岐不可、第三者の新規Conversation開始を定義する。active Conversation数はbot-botのみ数え、user-botを含めない。`outbound_turn_count`をAgent応答turnの`response_turn_count`へ整理する | docs/D2/REQUIREMENTS.md |
| MODIFIED | FR-126 | resume条件を「次発言者が自分」に変更し、最後のメッセージの送信者をConversation rootと交互性から導出する。候補はConversation単位とし、`candidateIndex`を維持する | docs/D2/REQUIREMENTS.md |
| MODIFIED | FR-127 | cooldownの説明から会話メッセージの方向概念への依存を除去する | docs/D2/REQUIREMENTS.md |
| MODIFIED | NFR-12 | Conversation Treeの返信relationを`message_relations`、Conversation所属を多対多association、Agent処理を別relationへ分離する | docs/D2/REQUIREMENTS.md |
| MODIFIED | AC-27 | Conversation Treeのnodeは外部メッセージ単位とし、Agentごとに複製しない。Conversation rootと返信ツリーrootを区別する | docs/D2/REQUIREMENTS.md |
| ADDED | AC-38 | Conversation TreeのCT-1〜CT-12をUnit / Integration / System testで検証する | docs/D2/REQUIREMENTS.md |
| MODIFIED | ADR-26 | Conversation所有、メッセージ、返信relation、association、処理Event/Run、rootの関係を新しいモデルへ更新する | docs/D2/ARCHITECTURE.md |
| MODIFIED | TEST_STRATEGY | Conversation Treeのテストケースmatrix（CT-1〜CT-12）を追加する | docs/D2/TEST_STRATEGY.md |
| MODIFIED | DEBUG_UI | Conversation Treeをmessages/message_relationsから構成し、Directionを表示しない | docs/D2/DEBUG_UI.md |

## 影響範囲

検索した語：`inbound`、`outbound`、`direction`、`outbound_turn_count`、`lastInbound`、`lastOutbound`、`parent_known`、`conversation_messages`、`Conversation Tree`、`PEER_CONVERSATION_MAX_ACTIVE`

| 場所 | 内容 | 対応 |
|---|---|---|
| docs/D2/REQUIREMENTS.md | FR-94 / FR-125 / FR-126 / FR-127 / NFR-12 / AC-27 | 更新する |
| docs/D2/ARCHITECTURE.md | ADR-26、Conversation table、Conversation Tree、Idle Gate | 更新する |
| docs/D2/TEST_STRATEGY.md | FR-94 / FR-125 / FR-126 / NFR-12 / AC-27 | 更新する |
| docs/D2/DEBUG_UI.md | Conversation Treeの表示とDirection | 更新する |
| docs/work/notes/2026-12-22-conversation-message-model-simplification.md | 起点の設計メモ | 維持する |
| src/infrastructure/persistence/schema.ts | 旧conversation_messages | Issue 407で更新する |
| src/infrastructure/persistence/postgres-runtime-persistence.ts | directionを使う候補作成 | Issue 408で更新する |
| src/debug-ui/ | Conversation Tree queryと表示 | Issue 409で更新する |
| tests/unit/debug-ui.test.ts | directionを含むTree fixture | Issue 409で更新する |
| tests/integration/persistence.test.ts | direction、parent_known、outbound_turn_count | Issue 407 / 408で更新する |

## 上流への反映

| 文書 | 反映内容 | 状態 |
|---|---|---|
| spec/ | このリポジトリには該当する一次ドキュメントがない | 不要 |
| docs/D2/REQUIREMENTS.md | Conversation Messageモデル、active数、resume条件 | 反映予定 |
| docs/D2/ARCHITECTURE.md | ADR-26と永続化モデル | 反映予定 |
| docs/D2/TEST_STRATEGY.md | CT-1〜CT-12のテストmatrix | 反映予定 |
| docs/D2/DEBUG_UI.md | Directionを表示しないConversation Tree | 反映予定 |

## Scope

- 設計メモの内容を正の文書へ反映する。
- `inbound` / `outbound`の会話メッセージ方向概念を要件から削除する。
- Conversationの2人参与者、交互発言、root、途中分岐禁止、第三者の新規Conversation開始を要件へ追加する。
- active Conversation数はbot-botのみ数えることを明記する。
- メッセージ、返信relation、Conversation所属、処理Event/Runの責務分離を要件・設計へ反映する。
- Conversation TreeのCT-1〜CT-12をテストケースmatrixとして追加する。
- `outbound_turn_count`を`response_turn_count`へ整理する。

## Out of scope

- コード、migration、testの実装（Issue 407〜409）。
- 一次ドキュメントの変更（該当なし）。

## Implementation notes

- 会話メッセージの`inbound` / `outbound`は削除する。EventやQueueの一般的な入力語として使う`inbound`は、会話メッセージの方向概念と区別して扱う。
- 会話メッセージの送信者は`sender_id`、返信relationは`message_relations`、Conversation所属は`conversation_messages`、Agent処理は`message_processing`とする。
- active Conversation数はAgentごとのbot-bot Conversation数とし、user-bot Conversationを含めない。
- 同一peerのactive上限は既存の`PEER_CONVERSATION_MAX_ACTIVE`を使う。
- Conversationはroot_message_idを持ち、2人の参与者が交互に発言する。Conversation内では途中のメッセージへ返信して分岐しない。
- 参与者でない第三者は、最後のメッセージへ返信して新しいConversationを開始できる。元Conversationは継続できる。

## Acceptance criteria

- [x] AC-406-1: FR-94 / FR-125 / FR-126 / FR-127 / NFR-12 / AC-27 / AC-38が新しいモデルへ更新されている。
- [x] AC-406-2: ARCHITECTUREのADR-26と永続化モデルが新しいモデルへ更新されている。
- [x] AC-406-3: TEST_STRATEGYにCT-1〜CT-12が追加されている。
- [x] AC-406-4: DEBUG_UIのConversation TreeからDirectionが削除されている。
- [x] AC-406-5: 要件・設計に`inbound` / `outbound`の会話メッセージ方向概念が残っていない。

## Tests

- FR-94: Conversationの返信relationがmessage IDで解決されること（文書確認）
- FR-125: 2人会話、交互発言、root、分岐禁止、第三者の開始、active数の定義（文書確認）
- FR-126: 次発言者をrootと交互性から導出するresume条件（文書確認）
- NFR-12: Conversation TreeのCT-1〜CT-12（文書確認）

## 実装メモ

- FR-94 / FR-125 / FR-126 / FR-127 / NFR-12 / AC-27 / AC-31 / AC-32 / AC-33を新しいConversation Messageモデルへ更新した。
- AC-38とTEST_STRATEGYのCT-1〜CT-12 matrixを追加した。
- ADR-26をmessages / message_relations / conversation_messages / message_processing、root、2人会話、途中分岐禁止、第三者の開始、active数（bot-botのみ）へ更新した。
- DEBUG_UIからConversation Goal/modeの残存記述とDirection表示を削除した。
- 設計メモをdocs/noteに置き、実装Issue 407〜409を分割した。
