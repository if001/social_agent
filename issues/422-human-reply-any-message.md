---
created_at: 2026-12-24
status: done
type: change
plan: []
requirements: [FR-125, FR-94, AC-33]
requires: agent
---

# 422 humanの返信を任意message・inactive Conversationへ許可する

## Background

現在の分岐規則は、bot同士の分岐が不用意に増えないよう、返信先を最後のmessageに限定し、inactiveなConversationへの返信を禁止している。

ユーザーは、humanが能動的に返信する場合はその制限を外すことを決めた。理由は、human自身が返信するかどうかを判断するため、bot同士のツリーが不用意に伸びることはないからである。

- humanはbotA-botB Conversationの任意のmessageへ返信できる
- 最後でないmessageへも返信できる
- inactiveなConversationへも返信でき、botは応答できる

修正後の例:

```text
A1 -> B1 -> A2 -> B3
             │     │
             │     └─ U2 -> B4（user-botB、root=B3）
             └─ U1 -> A4（user-botA、root=A2）
```

- `U1`はbotAのmessage `A2`への返信。新しいpairは`{human, botA}`、rootは`A2`。
- `U2`はbotBのmessage `B3`への返信。新しいpairは`{human, botB}`、rootは`B3`。
- botBはuser-botAのparticipantではないので返信できず、botAはuser-botBへ返信できない。
- Issue 421のとおり、祖先pairの探索はしない。元のConversationと同じpairへの直接分岐禁止は保つ。

## Dependencies

- Issue 420（done）
- Issue 421（done）

## 差分

| 種別 | ID | 内容 | 文書 |
|---|---|---|---|
| MODIFIED | FR-125 | humanの返信は最後のmessage・active状態に限定せず、participantなら継続、participantでなければ返信先の送信者との新Conversationを開始する | docs/D2/REQUIREMENTS.md |
| MODIFIED | FR-94 | humanのDiscord replyをFR-125のhuman例外へ接続し、inactive・過去messageのbot制限と区別する | docs/D2/REQUIREMENTS.md |
| MODIFIED | AC-33 | human返信の任意message・inactive例外と、bot返信の既存制限を確認する | docs/D2/REQUIREMENTS.md |
| MODIFIED | ADR-26 | humanの明示返信をbotの増殖防止制限から除外する | docs/D2/ARCHITECTURE.md |
| MODIFIED | DD-01 | human返信の規則、CT-5・CT-10・CT-11の期待、修正後の例を追加する | docs/D2/detailed-design/conversation-message-model.md |
| MODIFIED | AC-38 | CTの説明とhuman例外のtestを追加する | docs/D2/TEST_STRATEGY.md |

## 影響範囲

検索した語：human、participant、第三者の返信、inactive、最後のメッセージ、分岐、`decidePeerConversationBranch`、`conversationByExternalMessage`。

| 場所 | 内容 | 対応 |
|---|---|---|
| docs/D2/REQUIREMENTS.md | FR-125、FR-94、AC-33のhuman例外 | 更新する |
| docs/D2/ARCHITECTURE.md | ADR-26のhuman例外 | 更新する |
| docs/D2/detailed-design/conversation-message-model.md | 分岐規則、CT-5、CT-10、CT-11、human返信の例 | 更新する |
| docs/D2/TEST_STRATEGY.md | FR-125、CT-5、CT-10、CT-11の説明とtest | 更新する |
| docs/D2/DEBUG_UI.md | CT範囲とツリー表示は変更しない | 変更しない |
| src/application/agent-runtime.ts | human返信の判定とbranch入力 | 更新する |
| src/infrastructure/ui/discord-adapter.ts | human返信のDiscord受信でhuman判定をConversation解決へ渡す | 更新する |
| src/infrastructure/persistence/postgres-conversation-repository.ts | human返信時はinactive・human-authored messageを解決し、他Agent所有Conversationは拒否する | 更新する |
| src/application/peer-conversation-branch.ts | human返信の継続・新規を判定する入力 | 更新する |
| src/infrastructure/persistence/postgres-runtime-persistence.ts | 返信先messageの送信者を取得するlookup | 追加する |
| src/testing/in-memory-runtime-persistence.ts | 上記lookupのtest用実装 | 追加する |
| tests/unit/peer-conversation-branch.test.ts | human例外の判定test | 追加する |
| tests/integration/conversation-user-reply.test.ts | 上記integration testとDiscord resolveのintegration test | 追加する |
| tests/contract/discord-adapter.contract.test.ts | mentionなしhuman返信がhuman flagでresolveされるcontract test | 追加する |
| tests/integration/conversation-branch.test.ts | botの従来制限test | 変更しない |
| tests/integration/conversation-runtime-model.test.ts | Conversation lookup | 変更しない |
| docs/work/の既存記録 | 過去Issueの記録 | 変更しない |

## 上流への反映

| 文書 | 反映内容 | 状態 |
|---|---|---|
| docs/D1/PROJECT_OVERVIEW.md | Conversation分岐の詳細な規則やhuman例外は記述していない | 不要 |

## Scope

- humanが返信する場合:
  - humanがparticipantなら、任意のmessage・inactive状態から既存Conversationを継続し、inactiveをactiveに戻す。
  - humanがparticipantでないなら、返信先messageの送信者とhumanのpairで、返信先messageをrootとする新しいactiveなConversationを開始する。元Conversationのstatusは変えない。
- botが返信する場合は、最後のmessage・active状態の既存制限を維持する。
- active Conversation数の上限は従来どおりbot-bot Conversationだけを対象とする。
- 新しいDB列、migration、participant一覧は追加しない。返信先messageの送信者は既存のmessage dataから取得する。

## Out of scope

- botが第三者の返信として過去messageやinactive Conversationへ分岐する許可。
- 通常会話messageからのConversation開始規則の変更（既存のまま）。
- 既存testの全面的なCT番号再採番。
- DBスキーマ変更、migration、新しい永続フィールド。
- docs/D1の変更。

## Implementation notes

- humanの判定は`event.payload.senderKind === "human"`を使う。
- participant継続は、humanがhumanのuser-bot Conversationのparticipantで、現在のAgentもparticipantである場合に`continue`とする。active/inactive、最後/過去を問わない。inactive Continuationは既存rowのstatusをactiveへ戻す。
- 第三者のhuman返信は、返信先messageの送信者が現在のAgentである場合に`new`とする。現在のAgentは新しいpairの参与者でなければならない。
- 返信先messageの送信者は、既存のmessage tableを引くlookupで取得する。`replied.lastMessageSenderId`（Conversationの最後の送信者）とは別である。
- humanの新Conversationはuser-botなので、`PEER_CONVERSATION_MAX_ACTIVE`のpeer active数には数えない。
- botの返信にはhuman例外を適用しない。
- Issue 421の祖先pair探索なしの規則、直接same-pair分岐禁止は変更しない。
- Discordの`conversationRepository.resolve(agentId, externalMessageId, fromHuman?)`はhuman返信時だけ`fromHuman=true`。human返信ではinactive Conversationとhuman自身が送ったmessageを解決できる。他Agent所有のConversationだけを含むmessageはstatusが得られないため解決しない。botの呼び出しは従来どおりactiveかつ自分が送ったmessageに限定する。

## Acceptance criteria

- [x] AC-422-1: humanがbotA-botB Conversationの最後でないmessageへ返信すると、返信先messageの送信者とhumanのpair、そのmessageをrootとする新しいactiveなConversationが開始される。
- [x] AC-422-2: humanがinactiveなbotA-botB Conversationの任意のmessageへ返信すると、返信先messageの送信者とhumanのpair、そのmessageをrootとする新しいactiveなConversationが開始され、元Conversationはinactiveのままである。
- [x] AC-422-3: humanがparticipantのuser-bot Conversationでは、任意のmessageへの返信とinactiveからの返信が同じConversationを継続し、inactiveならactiveに戻る。rootは変わらず、新しいConversationを作らない。
- [x] AC-422-4: botの最後でないmessageへの返信・inactiveなConversationへの返信は従来どおりblockされ、返信者humanの例外をbotへ適用しない。
- [x] AC-422-5: 追加・変更したtest、型検査が成功し、trace_checkの既存ERROR/WARNに今回の差分由来のものがなく、spec-analyze changeでCRITICAL/HIGHがない。DBスキーマ・migration・新しい永続フィールドを追加していない。
- [x] AC-422-7: Discordのhuman返信はmentionがなくても、inactiveなConversationのmessageとhuman自身が送ったmessageを解決してruntimeへ届き、他Agentが所有するConversationのmessageは受理しない。
- [x] AC-422-6: 修正後の例でuser-botAはroot=A2、user-botBはroot=B3で独立し、各Conversationのparticipantでないbotは返信できない。

## Tests

- `tests/integration/conversation-user-reply.test.ts`: humanがactiveなbotA-botB Conversationの過去messageへ返信すると、送信者との新しいuser-bot Conversationがroot=過去messageで始まる
- `tests/integration/conversation-user-reply.test.ts`: humanがinactiveなbotA-botB Conversationへ返信すると新しいuser-bot Conversationが始まり、元はinactiveのまま
- `tests/integration/conversation-user-reply.test.ts`: humanがuser-bot Conversationの過去message・inactive Conversationへ返信すると同じConversationを継続・active化する
- `tests/integration/conversation-user-reply.test.ts`: 修正後の例でuser-botAとuser-botBが別pair・別rootで共存する
- `tests/integration/conversation-user-reply.test.ts`: FR-94, FR-125: inactive・human-authored messageのresolveをhuman flagで許可し、他Agent所有Conversationは許可しない
- `tests/contract/discord-adapter.contract.test.ts`: FR-125: mentionなしのhuman返信をhuman flag付きでresolveし、directとしてQueueへ渡す
- `tests/unit/peer-conversation-branch.test.ts`: humanのparticipant継続と第三者の新規開始は、inactive・非最終messageでも許可する
- `tests/integration/conversation-branch.test.ts`: botのinactive・非最終messageのblockは既存のまま
- レビュー記録: `docs/work/reviews/2026-12-24-issue-422.md`
- spec-analyze: `docs/work/analyze/2026-12-24-422-change.md`
