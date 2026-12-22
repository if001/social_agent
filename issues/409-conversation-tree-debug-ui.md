---
created_at: 2026-12-22
status: done
type: change
plan: []
requirements: [NFR-12]
requires: agent
---

# 409 Conversation Treeをmessage relationへ移行しCTテストを追加する

## Background

Issue 407で、メッセージ本体、返信relation、Conversation所属、処理Event/Runを分離した。Issue 408でRuntimeの会話構造を更新する。Debug UIのConversation Treeは、現在Agentごとの`conversation_messages`を親子relationの正本としているため、新しい保存モデルへ移行する必要がある。

## Dependencies

Issue 406、407に依存する。Issue 408と統合テストで接続する。

## Scope

- Debug UI repositoryのConversation Tree queryを`messages` / `message_relations` / `conversation_messages` / `message_processing`から構成する。
- 同じ外部メッセージをAgentごとに複数node表示しない。
- Conversation statusとEvent/Run traceをassociationからjoinする。
- Conversation rootと返信relation全体のrootを区別して表示する。
- Conversation message表示から`direction`を削除し、senderを表示する。
- Conversation TreeのCT-1〜CT-12をunit / integration testとして追加する。
- 既存のConversation Tree test fixtureを新しいmodelへ更新する。

## Out of scope

- Runtimeの会話分岐ロジック（Issue 408）。
- 保存モデルのmigration（Issue 407）。
- 要件・設計文書（Issue 406）。ただし実装中に判明した既存記述との不整合は「上流への反映」に記録する。

## Implementation notes

- CT-1〜CT-12は[設計メモ](../docs/work/notes/2026-12-22-conversation-message-model-simplification.md)の内容和で定義する。
- Conversation Treeはメッセージ単位のnodeを持ち、各nodeに利害するConversation associationと処理traceをrecordとして保持する。
- 親message rowが存在しないrelationはparent unknown rootとして扱う。
- 同じmessageのAgentごとの処理をnodeのrecordへ集約し、node自体を複製しない。
- Conversation TreeはinactiveなConversationのメッセージも表示対象に含められる。active数には含めない。
- page scriptから`direction`表示を削除する。

## Acceptance criteria

- [x] AC-409-1: CT-1〜CT-12がDebug UI unit / integration testとして実装されている。
- [x] AC-409-2: Conversation Tree queryが新しい保存モデルを使用している。
- [x] AC-409-3: 同じ外部メッセージが1ノードとして表示される。
- [x] AC-409-4: Conversation status、Event / Run trace、rootの差が表示できる。
- [x] AC-409-5: Conversation表示から`direction`が削除されている。
- [x] AC-409-6: 関連unit / integration testが通る。

## Tests

- NFR-12: CT-1〜CT-12
- NFR-12: Conversation Treeのqueryと画面表示

## 上流への反映

- `docs/D2/DEBUG_UI.md`: CT-2に合わせてConversation Treeはすべてのメッセージrootを表示する記述へ更新し、CTのunit / integration testファイルを追記した。
- `docs/D2/TEST_STRATEGY.md`: AC-38の対応にSystem testを残し、実施したCT testのファイルを追記した。

## 実装メモ

- Conversation Tree queryは`messages` / `message_relations` / `conversation_messages` / `message_processing`から構成し、対象AgentのConversationと処理だけをjoinする。
- 同じmessageは1nodeに集約し、各recordのConversation status、Conversation root、Event / Run traceを表示する。Conversation rootと返信ツリーrootは別の表示にした。
- 送受信方向の`direction`をqueryとpage表示から削除した。
- active Conversation数はbot-botのみを数えるhelperをpageで使用し、user-botを参考表示に分けた。
- 親messageが取得範囲外の場合は、取得済みnodeから計算した`parentKnown`で親不明rootと表示する。
- テスト: `tests/unit/conversation-tree.test.ts`, `tests/unit/debug-ui.test.ts`, `tests/integration/conversation-tree.test.ts`, `tests/integration/persistence.test.ts`, `tests/integration/conversation-branch.test.ts`, `tests/system/active-conversation-preference.test.ts`。
- レビュー記録: `docs/work/reviews/2026-12-22-issue-409.md`。
