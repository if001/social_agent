---
created_at: 2026-12-22
status: done
type: change
plan: []
requirements: [FR-94, FR-125, NFR-12]
requires: agent
---

# 407 Conversation Messageの保存モデルを分離する

## Background

Issue 406で、メッセージidentity、返信relation、Conversation所属、Agentごとの処理を分離する方針を確定する。現在の`conversation_messages`は、この4つをAgentごとの1行へ詰め込み、同じメッセージと返信relationを複製している。

本Issueでは、保存モデル、migration、既存データのbackfill、データアクセスを新しい構造へ移す。Idle resumeやDebug UIの表示仕様はIssue 408 / 409で更新する。

## Dependencies

Issue 406の要件・設計更新に依存する。

## Scope

- `messages`、`message_relations`、多対多の`conversation_messages`、`message_processing`を追加する。
- `conversations.root_message_id`を追加し、既存Conversationのrootをbackfillする。
- 既存`conversation_messages`からメッセージ、送信者、返信relation、Conversation所属、処理Event/Runをbackfillする。
- 旧`conversation_messages`の`agent_id`、`direction`、`parent_external_message_id`、`parent_known`、`event_id`、`run_id`を削除する。
- Conversationの書き込み・読み取りコードを新しい表へ移す。
- `reset-runtime`の削除対象を新tableに合わせる。
- 要件・設計との差分を残さない。

## Out of scope

- Idle Gateのresume条件と候補payloadの仕様変更（Issue 408）。
- Debug UIのConversation Tree表示変更（Issue 409）。
- 要件・設計文書の更新（Issue 406）。

## Implementation notes

- `messages.sender_id`は送信者のcanonical subjectまたはAgent IDとする。
- `message_relations`はchild messageごとに1つのparent relationを持つ。親rowが存在しないrelationも保持し、親不明rootとして扱えるようにする。
- `conversation_messages`の主キーは`(conversation_id, message_id)`とする。同じAgentの複数Conversationが同じメッセージを共有できる。
- `message_processing`の主キーは`(agent_id, message_id)`とし、Event / Runを保持する。
- メッセージ本文は複製せず、既存のEvent / Run / Outboxから表示時に取得する。
- 既存データの移行では、同じexternal message IDのAgent別行を`messages`へ統合し、送信者をoutbound側Agentまたは受信Eventのsubjectから決定する。
- 既存Conversationのrootは、そのConversationに属する最も古いメッセージとする。
- 旧`direction`、`parent_known`、`parent_external_message_id`を残さない。
- migrationはDrizzleで生成し、既存tableの変換とbackfillを明示的に行う。

## Acceptance criteria

- [x] AC-407-1: `messages`、`message_relations`、`conversation_messages`、`message_processing`が作成されている。
- [x] AC-407-2: `conversations.root_message_id`が存在し、既存Conversationのrootがbackfillされている。
- [x] AC-407-3: 同じ外部メッセージが`messages`に1行、返信relationが`message_relations`に1行保存される。
- [x] AC-407-4: AgentごとのConversation所属と処理Event/Runが分離されている。
- [x] AC-407-5: 旧`direction`、`parent_known`、`parent_external_message_id`と旧保存形が削除されている。
- [x] AC-407-6: Conversationの読み書きとreset-runtimeが新しいtableを使用している。
- [x] AC-407-7: migration、backfill、schema testが通る。

## Tests

- FR-94: 返信relationからConversationを解決できる。
- FR-125: Conversation rootと所属メッセージを保存できる。
- NFR-12: 同一メッセージが複数Agentのrecordとして重複nodeにならず、返信relationが1つだけ保存される。
- FR-125, NFR-12: schema、migration backfill、既存データ変換、reset-runtime。

## 実装メモ

- `messages` / `message_relations` / 多対多`conversation_messages` / `message_processing`を追加し、旧`conversation_messages`をlegacy tableへ退避してbackfill後に削除した。
- `conversations.outbound_turn_count`を`response_turn_count`へrenameし、`root_message_id`を追加した。既存Conversationのrootは最も古い所属メッセージからbackfillする。
- `message_processing`にはAgentごとのEvent / Runに加えてcorrelationを保持し、旧message rowの解決に使う。メッセージ本文は複製しない。
- 新規Conversationのrootは、属するメッセージのうち最も古いものから決める。返信先の親rowが存在しない場合は受信messageがrootになる。outbound登録はnull rootの事後補完に使う。
- `scripts/grant-conversation-privileges.ts`へ新tableを追加した。
- テスト: `tests/integration/conversation-message-schema.test.ts`, `tests/integration/conversation-message-migration.test.ts`, `tests/integration/persistence.test.ts`, `tests/integration/conversation-branch.test.ts`, `tests/integration/reset-runtime.test.ts`, `tests/integration/debug-ui-repository.test.ts`。
- レビュー記録: `docs/work/reviews/2026-12-22-issue-407.md`。
