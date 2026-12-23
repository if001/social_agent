---
created_at: 2026-12-23
status: done
type: change
plan: []
requirements: [FR-94, FR-125, AC-33, AC-38]
requires: agent
---

# 415 Conversation外の通常メッセージへの返信でConversationを開始する

## Background

[Conversation Messageモデル](../docs/D2/detailed-design/conversation-message-model.md)のConversation Treeは、Discordの返信relationから作るメッセージのforestである。通常会話メッセージへの返信は、返信先をrootとする2人会話を開始する。

現在のRuntimeは、返信先messageがどのConversationにも属さない場合、Agent Coreへ進まず`no-external-action`で終了する。このため、akaの通常会話メッセージにuserが返信しても、akaは応答できない。

通常会話メッセージはbotとuserのどちらが送信してもよい。botが通常会話メッセージへ返信する場合も、userがbotの通常会話メッセージへ返信してbotが応答する場合も、会話を開始する。

## Dependencies

なし。

## Scope

- `docs/D2/detailed-design/conversation-message-model.md`のConversation Treeに、通常会話メッセージへの返信でConversationを開始する規則とCT-13、CT-14を追加する。
- `docs/D2/REQUIREMENTS.md`のFR-94、FR-125、AC-38を新しい規則へ合わせる。
- `docs/D2/design/conversation.md`、`docs/D2/ARCHITECTURE.md`、`docs/D2/TEST_STRATEGY.md`、`docs/D2/DEBUG_UI.md`の関連記述とCTの範囲を更新する。
- Runtimeで、返信先がどのConversationにも属さない通常メッセージで、その送信元が現在のAgent自身である場合、Agent Coreへ進み、新しいConversationを開始する。
- 既存Conversationへの返信、inactive Conversationへの返信、未知の返信先への返信の扱いは変えない。
- CT-13、CT-14のUnit / Integration / System testを追加する。

## Out of scope

- Web Archive、reset、emotion、Debug UIの表示変更。
- 保存前・取得範囲外の親messageを新規Conversationのrootとして復元する処理。
- 既存のConversation TreeのCT-1〜CT-12の意味の変更。
- 過去のIssue文書の修正。
- `docs/D1/PROJECT_OVERVIEW.md` OV-21の旧状態語彙・Goal / mode記述の移行（既存の別Issue 413の範囲）。

## 差分

通常会話メッセージへの返信を、Conversation外の返信として拒否せず、新しいConversationの開始として扱う。

## 影響範囲

検索した語：`conversationByExternalMessage`、`conversation.not_started`、`通常メッセージ`、`CT-12`

| 場所 | 内容 | 対応 |
|---|---|---|
| `src/application/agent-runtime.ts` | 返信先Conversationがない場合の分岐 | 通常メッセージの返信を許可する |
| `src/infrastructure/persistence/postgres-runtime-persistence.ts` | 通常メッセージの送信元取得 | 新しい参照を追加する |
| `src/infrastructure/persistence/event-transaction.ts` | 新しいConversationのroot設定 | 入力rootをmemberとして登録し、root未設定のConversationへ反映する |
| `src/testing/in-memory-runtime-persistence.ts` | テスト用の通常メッセージ取得 | テストから設定できるようにする |
| `tests/unit/conversation-tree.test.ts` | Conversation Treeの構造test | CT-13、CT-14を追加する |
| `tests/system/active-conversation-preference.test.ts` | 返信先Conversationによる分岐test | 通常メッセージの返信を確認する |
| `tests/integration/conversation-normal-message.test.ts` | 実DBのConversation開始test | CT-13、CT-14とbot応答の返信relation・membershipを確認する |
| `docs/D2/detailed-design/conversation-message-model.md` | Conversation Treeの基準 | CT-13、CT-14を追加する |
| `docs/D2/REQUIREMENTS.md` | FR-94、FR-125、AC-38 | 更新する |
| `docs/D2/design/conversation.md` | Conversationの設計 | 通常会話メッセージからの開始を追記する |
| `docs/D2/ARCHITECTURE.md` | ADR-26 | 追記する |
| `docs/D2/TEST_STRATEGY.md` | CT test matrix | CT-13、CT-14を追加する |
| `docs/D2/DEBUG_UI.md` | Conversation TreeのCT範囲 | CT-1〜CT-14へ更新する |

## 上流への反映

| 文書 | 反映内容 | 状態 |
|---|---|---|
| `docs/D2/detailed-design/conversation-message-model.md` | 通常会話メッセージへの返信の規則とCT-13、CT-14 | 反映済み |
| `docs/D2/REQUIREMENTS.md` | FR-94、FR-125、AC-33、AC-38 | 反映済み |
| `docs/D2/design/conversation.md` | Conversationの設計 | 反映済み |
| `docs/D2/design/system-implementation.md` | Conversationの開始経路 | 反映済み |
| `docs/D2/ARCHITECTURE.md` | ADR-26 | 反映済み |
| `docs/D2/TEST_STRATEGY.md` | CT test matrix、FR-94、FR-125の参照 | 反映済み |
| `docs/D2/DEBUG_UI.md` | Conversation TreeのCT範囲、Integration testの参照 | 反映済み |

## Acceptance criteria

- [x] AC-415-1: Conversation Treeに、通常会話メッセージへの返信でConversationを開始する規則とCT-13、CT-14がある。
- [x] AC-415-2: 現在のAgent自身の通常会話メッセージへuserが返信すると、Agent Coreが呼ばれ、user-bot Conversationが開始する。
- [x] AC-415-3: 現在のAgent自身の通常会話メッセージへbotが返信すると、Agent Coreが呼ばれ、bot-bot Conversationが開始する。
- [x] AC-415-4: userまたはbotの通常会話メッセージへbotが返信すると、Conversationが開始する。
- [x] AC-415-5: inactive Conversationへの返信、未知のmessageへの返信、他Agentの通常会話メッセージへの返信は、従来どおり応答しない。
- [x] AC-415-6: CT-13、CT-14のUnit / Integration / System testが成功する。
- [x] AC-415-7: FR-94、FR-125、AC-33、AC-38、design、architecture、test strategy、debug UIの記述が新しい規則と一致する。

## Tests

- Unit: `tests/unit/conversation-tree.test.ts`でCT-13、CT-14の木構造を確認する。
- System: `tests/system/active-conversation-preference.test.ts`で通常会話メッセージへの返信がAgent Coreへ進むことを確認する。
- Integration: `tests/integration/conversation-normal-message.test.ts`で実DBにConversation、root、incoming replyとbot応答のmessage relation・membershipが作られることを確認する。
- 既存のinactive・branch guardのtestを維持する。

## 実装メモ

- 通常会話メッセージとは、`messages`に保存され、対象Agentの`conversation_messages`に属さないmessageを指す。
- 受信した返信Eventから新しいConversationを開始できるのは、返信先の通常会話メッセージが現在のAgent自身の送信したものである場合に限る。`normalMessageByExternalMessage(agentId, externalMessageId)`で対象Agentのmessageだけを引けることで表現する。
- 通常会話メッセージへbotが返信する経路（通常の受信Eventからの応答）は、既存のConversation開始処理で扱う。通常会話メッセージの送信元はbotでもuserでもよい。
- 新しいConversationのrootは返信先の通常会話メッセージ、子は返信messageとする。Conversation作成時はevent transactionで明示的なrootMessageIdを優先して設定する。同じ時刻のmessageでも返信先がrootになり、root未設定時のearliest補完は残す。
- 返信先がinactive Conversationに属する場合と未知のmessageの場合は、従来どおり応答せず新しいConversationも開始しない。他Agentの通常会話メッセージへの返信も開始しない。
- Integration testでは、応答outboxを`PostgresConversationRepository.registerOutbound()`へ渡し、bot応答messageの返信relationとConversation membershipまで確認する。
- レビュー記録: `docs/work/reviews/2026-12-23-issue-415.md`
- spec-analyze: `docs/work/analyze/2026-12-23-415-change.md`
