---
created_at: 2026-12-22
status: done
type: change
plan: []
requirements: [FR-94, FR-125, FR-126, FR-127]
requires: agent
---

# 408 Conversationの交互発言・root・Idle resumeを実装する

## Background

Issue 406で、Conversationは2人の参与者が交互に発言し、rootを持ち、途中で分岐しないこと、第三者は最後のメッセージから新しいConversationを開始できることを決めた。Issue 407でメッセージ、返信relation、Conversation所属、処理Event/Runの保存モデルを分離する。

本Issueでは、Runtimeの分岐判定、Idle Gateのresume候補、active Conversation数、turn counterを新しい会話モデルへ合わせる。

## Dependencies

Issue 406、407に依存する。

## Scope

- Conversationの参与者、root、交互発言、途中分岐禁止、第三者の新規Conversation開始をRuntimeで扱う。
- Idle Gateの`resume`条件を「次発言者が自分」に変更する。
- `resume`候補payloadから`lastInbound` / `lastOutbound`を削除し、最後のメッセージのsenderと内容を渡す。
- 最後のメッセージは対象Conversation内のものとし、別Conversationの最新メッセージに影響されないようにする。
- active Conversation数はbot-bot Conversationだけを数え、user-botを含めない。
- Agent応答turn counterを`response_turn_count`として実装・migrationする。
- Conversationの分岐guardを、同じConversationの参与者による途中メッセージへの返信を拒否する形へ更新する。
- 第三者による最後のメッセージへの返信を許可する。
- 既存のRuntime persistence、observation gate context、bot compositionのmessage lookupを新しい保存モデルへ接続する。

## Out of scope

- Debug UIのConversation Tree queryとページ表示（Issue 409）。
- 要件・設計文書の更新（Issue 406）。
- 保存モデルのmigration（Issue 407）。

## Implementation notes

- 次発言者は、Conversation rootの送信者、参与者、交互発言の順序から求める。最後のメッセージの送信者が自分なら次は相手、相手なら次は自分とする。
- `resume`の候補はConversation単位とし、同一peerに複数activeがあっても`candidateIndex`で区別する。
- 分岐禁止はConversationの参与者にだけ適用する。参与者でない第三者は、そのConversationの最後のメッセージへ返信して新しい2人会話を開始できる。
- 元Conversationが新しいConversationの開始後も継続することを許す。
- `conversationByExternalMessage`と`conversationContainsExternalMessage`は`messages` / `conversation_messages`から解決する。
- `registerOutbound`は送信メッセージを`messages`と返信relationへ保存し、Conversation所属をassociationへ追加する。
- `activePeerConversationCount`相当のカウントはbot-botのみを数える。user-botはカウントしない。
- 旧`direction`、`lastInbound`、`lastOutbound`を状態判定に使わない。

## Acceptance criteria

- [x] AC-408-1: 2人会話のroot、参与者、交互発言から次発言者が決まる。
- [x] AC-408-2: Idle Gateはactive Conversationのうち次発言者が自分のものだけをresume候補にする。
- [x] AC-408-3: 別Conversationの最新メッセージが対象Conversationのresume可否に影響しない。
- [x] AC-408-4: 同じConversationの参与者は途中のメッセージへ返信して分岐できない。
- [x] AC-408-5: 参与者でない第三者は最後のメッセージへ返信して新しいConversationを開始でき、元Conversationは継続できる。
- [x] AC-408-6: active Conversation数はbot-botのみを数え、user-botを含めない。
- [x] AC-408-7: `response_turn_count`と`burst_turn_count`がdirectionなしで計算される。
- [x] AC-408-8: Runtime、Idle Gate、persistenceのunit / system / integration testが通る。

## Tests

- FR-94: 返信relationとmessage associationから返信先Conversationを解決する。
- FR-125: root、交互発言、途中分岐禁止、第三者の開始、active数の対象範囲。
- FR-126: 次発言者が自分のConversationだけがresume候補になる。
- FR-127: cooldownとTTLが新しい会話モデルでも適用される。

## 実装メモ

- 返信先messageから対象Conversationを解決し、参与者は最後のmessageだけ継続できるようにした。途中messageへの返信は拒否する。
- 参与者でない第三者は、対象Conversationの最後のmessageから新しい2人会話を開始できる。新しいConversationは返信先messageをrootとして共有し、元Conversationはinactiveにしない。
- 参加者でない返信先がどのConversationにも属さない場合は、active上限に空きがあっても応答しない。
- 新規Conversationのcorrelationは返信元Conversationから継承せず、受信messageのidentityを使う。継続時は対象Conversationのcorrelationを使う。
- Conversationごとの最後messageから次発言者を判定し、Idle Gateの候補は次発言者が自分の場合だけにした。候補payloadは`lastMessage: { sender, content }`へ変更し、旧`lastInbound` / `lastOutbound`を削除した。
- active Conversation数はbot-botだけを数え、user-botを含めない。同一peerの複数activeを許し、旧「newest active conversation」選択経路を削除した。
- テスト: `tests/unit/peer-conversation-branch.test.ts`, `tests/unit/idle-conversation-gate.test.ts`, `tests/system/active-conversation-preference.test.ts`, `tests/system/idle-resume.test.ts`, `tests/system/observation-gate.test.ts`, `tests/integration/conversation-runtime-model.test.ts`, `tests/integration/conversation-branch.test.ts`, `tests/integration/persistence.test.ts`。
- レビュー記録: `docs/work/reviews/2026-12-22-issue-408.md`。
