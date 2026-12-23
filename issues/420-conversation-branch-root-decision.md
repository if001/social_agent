---
created_at: 2026-12-23
status: done
type: change
plan: []
requirements: [FR-125, AC-33, AC-38]
requires: agent
---

# 420 Conversation分岐のrootと同一pair再入を確定・実装する

## Background

Issue 419のテストケース再整理で、第三者が最後のメッセージへ返信して新しいConversationを開始するとき、分岐先のrootを2通り記載していることが分かった。

- CT-11: 分岐元の最後のメッセージをrootとして共有する
- CT-12: 第三者の返信メッセージを新しいConversationのrootにする

また、別のpairを経由して同じpairへ再到着する例をCT-11hとしていた。ユーザーは2026-12-23に次のように決めた。

- 分岐先のrootは分岐元の最後のメッセージとする。CT-11を採用し、CT-12を削除する
- CT-11hを削除し、この分岐が発生しないことをtestする。同じpairのConversationが、分岐元とmessageを共有するConversation群に既にある場合は、第三者の返信でも新しいConversationを開始しない（AgentごとのConversation stateについて判定する）
- 同じpairの独立した新しいConversationは、messageを共有しないため、これまでどおり許可する
- 分岐先のpairは最後のメッセージの送信者と第三者のpairであり、新しいConversationを開始できるのはそのpairの参与者である現在のAgentだけとする
- `conversation-message-model.md`から「現在の問題」と「移行」の見出しと本文を削除する

## Dependencies

- Issue 419（done）

## 差分

| 種別 | ID | 内容 | 文書 |
|---|---|---|---|
| MODIFIED | FR-125 | 分岐先のrootを分岐元の最後のメッセージとし、pairを最後の送信者と第三者のpairにし、新しいConversationを開始する現在のAgentの分岐系統に同じpairのConversationがある場合は分岐しない | docs/D2/REQUIREMENTS.md |
| MODIFIED | AC-33 | 分岐先のroot、pairの参与者、同じAgentのConversationに同じpairがある場合の分岐禁止を確認する | docs/D2/REQUIREMENTS.md |
| MODIFIED | AC-38 | CT-1〜CT-11へ更新する | docs/D2/REQUIREMENTS.md |
| MODIFIED | ADR-26 | 分岐先のrootと同一pair再入禁止を反映する | docs/D2/ARCHITECTURE.md |
| MODIFIED | DD-01 | 分岐規則とCT-1〜CT-11のケースを更新し、不要な2節を削除する | docs/D2/detailed-design/conversation-message-model.md |

## 影響範囲

検索した語：CT-12、CT-11h、CT-11 h、直接同じpair、別のpairを経由、分岐系統、現在の問題、移行、root、lastMessageSenderId。

| 場所 | 内容 | 対応 |
|---|---|---|
| docs/D2/detailed-design/conversation-message-model.md | CT-12、CT-11h、root二択の記述、分岐規則、現在の問題、移行 | 更新する |
| docs/D2/REQUIREMENTS.md | FR-125、AC-33、AC-38 | 更新する |
| docs/D2/ARCHITECTURE.md | ADR-26 | 更新する |
| docs/D2/TEST_STRATEGY.md | AC-38、CTマトリクス、FR-125の確認内容 | 更新する |
| docs/D2/DEBUG_UI.md | Conversation TreeのCT範囲 | 更新する |
| src/application/peer-conversation-branch.ts | 分岐判定 | 更新する |
| src/application/agent-runtime.ts | 最後の送信者と第三者のpair、pairの参与者、分岐判定へ同じpairの履歴を渡す | 更新する |
| src/infrastructure/persistence/postgres-runtime-persistence.ts | 最後のメッセージの送信者と、分岐系統のsame-pair検出 | 更新する |
| tests/unit/peer-conversation-branch.test.ts | 同じpairが分岐系統にある場合と、pairの参与者でない場合の判定 | 追加する |
| tests/integration/conversation-branch.test.ts | CT-11hの分岐が起きないこと、最後の送信者のpair、独立したsame pairの許可 | 追加する |
| tests/integration/conversation-runtime-model.test.ts | 最後のメッセージの送信者、分岐系統の範囲 | 更新・追加する |
| tests/integration/persistence.test.ts | 第三方分岐の対話例の最後のメッセージ送信者をpairの参与者に合わせる | 更新する |
| tests/system/active-conversation-preference.test.ts | conversationByExternalMessageの返却stubへ最後の送信者を追加する | 更新する |
| tests/system/observation-gate.test.ts | conversationByExternalMessageの返却stubへ最後の送信者を追加する | 更新する |
| tests/unit/conversation-tree.test.ts | 旧CT番号のケース | 今回は変更しない（test全体の再採番は別作業） |
| docs/work/の既存記録 | 旧CT番号、未決事項 | 更新しない（履歴） |

## 上流への反映

| 文書 | 反映内容 | 状態 |
|---|---|---|
| docs/D1/PROJECT_OVERVIEW.md | Conversation分岐のrootとpairの規則は記述していないため変更不要 | 不要 |

## Scope

- D2の分岐規則、要件、受入条件、アーキテクチャ決定、test戦略を更新する。
- Conversation分岐の判定で、分岐元とmessageを共有する現在のAgentのConversation群に同じpairのConversationがあれば新しいConversationを作らない。
- CT-11hで示した分岐が発生しないことを、Unit/Integration testで確認する。
- 同じpairの独立した新規Conversationが引き続き許可されることを確認する。
- 詳細設計から「現在の問題」「移行」を削除する。

## Out of scope

- 既存testの全面的なCT番号再採番。今回追加・変更するtestだけが新しい規則を確認する。
- Runtimeのその他のConversation方針の変更。
- docs/D1の変更。変更が必要なら承認を求める。
- 過去のIssue、docs/workの記録の書き換え。

## Implementation notes

- rootは`conversation.root_message_id`が指すmessage。共有rootは、元Conversationの最後のmessageを新しいConversationの最初のmessageとしても含めることである。
- 分岐系統は、messageを共有するConversationのまとまりとする。一方のpairが同じでもmessageを共有しない独立したConversationは含めない。
- same-pairの検出は、分岐元のConversationから共有messageをたどったConversation群のうち、現在のAgentが所有し、所有者と相手の集合が新しいpairと一致するConversationを確認する。pairは順序を持たない。
- ConversationはAgentごとに独立した状態を持つため、別のAgentが持つ同じpairのConversationは重複としない。同じpair・同じmessageを共有するAgentごとのConversation stateは許容する。
- 同じpairの履歴は、participantが最後のmessageへ返信して継続する場合は禁止しない。第三者の返信で新しいConversationを作る場合だけ確認する。
- 分岐先のpairは最後のmessageの送信者と第三者で作る。現在のAgentがそのpairの参与者でない場合は、そのAgentは新しいConversationを開始しない。
- `conversationByExternalMessage`は最後のmessageの送信者IDも返す。pairの判定に現在のAgentやcounterpartを使わず、最後の送信者から計算する。
- 分岐前の最後のmessageが現在のAgent以外の送信者であることを確認するintegration testと、messageを共有しない独立したsame pairでは分岐できるintegration testを追加した。
- 分岐元を現在のAgent所有のConversationだけに限定せず、shared messageから他Agent所有のConversationも探す。返す結果へ所有者IDを追加し、pair=`{owner, counterpart}`を再利用する。
- 他Agent所有Conversationは、現在のAgentがpairのparticipantでない場合は第三者の分岐元として使う。現在のAgentがparticipantの場合はそのrowを継続に使わず、自分のConversation rowで解決する。
- 現在のAgentがparticipantで自分のrowがない場合は、activeで相手participantからの通常メッセージ返信なら自分のConversation stateを開始する。ただし現在のAgentの分岐系統に同じpairのConversationが既にある場合は開始しない。inactiveなConversationへの返信はblockする。第三者の最後への返信は通常の分岐規則を適用する。
- 候補が複数ある場合は、現在のAgentと送信者の両方をparticipantに含むConversationを優先する。
- 現在のAgentが分岐元のparticipantでない場合は、event senderが最後のmessageの送信者であるときに現在のAgentを第三者として扱い、pair=`{lastSender, currentAgent}`で開始する。所有者のためだけの属性や参与者一覧は追加しない。
- `senderIsParticipant`入力を、現在のAgentのConversationをparticipantが継続するかどうかを表す`participantReply`へ改名した。
- CT-9で他Agentが作ったConversationへfallbackして継続を壊さないよう、参加者としての継続を確認するtestと、第三者が作ったpairへ最後の送信者側のAgentが自分のConversationを開始できるtestを追加した。
- 新しいDB列や参加者一覧、分岐専用の所有者属性は追加していない。所有者IDは既存の`conversations.agent_id`を結果へ含めただけである。
- testはCT-11hの再現に加え、messageを共有しない独立したsame pairでは誤って拒否しないことを確認する。

## Acceptance criteria

- [x] AC-420-1: 分岐先のrootは分岐元の最後のメッセージとし、CT-12が正の文書とtest matrixから削除されている。
- [x] AC-420-2: 新しいConversationを開始する現在のAgentの分岐系統に同じpairのConversationが既にある場合、第三者の返信でもmirror開始でも新しいConversationを開始しない。CT-11hの分岐が起きないことをtestで確認する。
- [x] AC-420-3: messageを共有しない同じpairの独立した新しいConversationは、引き続き許可される。
- [x] AC-420-4: `conversation-message-model.md`から「現在の問題」「移行」の見出しと本文が削除されている。
- [x] AC-420-5: 差分の各IDと影響範囲の「更新する」項目が正の文書に反映され、CT範囲がCT-1〜CT-11で一致する。
- [x] AC-420-6: 追加・変更したtest、型検査、ID検査が成功し、spec-analyze changeでCRITICAL/HIGHがない。
- [x] AC-420-7: 新しいpairは最後のメッセージの送信者と第三者のpairであり、現在のAgentがそのpairに含まれない場合は新しいConversationを開始しない。
- [x] AC-420-8: 最後のメッセージの送信者が別の主体で、現在のAgentが第三者tとして返信する場合も、pair `{s,t}`、root=最後のメッセージ、所有者=tのConversationを開始できる。
- [x] AC-420-9: 現在のAgentがparticipantで他Agent所有のConversationに同じmessageが含まれていても、そのrowを現在のAgentのConversationとして継続しない。
- [x] AC-420-10: 現在のAgentがparticipantで自分のConversation rowがない場合、activeな同一pairの通常会話開始を許可し、inactiveまたは最後でないmessageへの返信はblockする。第三者の最後への返信には通常の分岐規則を適用する。

## Tests

- `tests/unit/peer-conversation-branch.test.ts`: CT-10, AC-33, FR-125: blocks a third party when the same pair already exists in the branch family
- `tests/integration/conversation-branch.test.ts`: CT-10, AC-33, FR-125: blocks the CT-11h branch when the same pair already exists in the branch family
- `tests/integration/conversation-branch.test.ts`: CT-10, AC-33, FR-125: uses the last sender for the branch pair and blocks when this Agent is not a participant
- `tests/integration/conversation-branch.test.ts`: CT-10, AC-33, FR-125: allows a third-party branch when the same pair exists only outside the branch family
- `tests/integration/conversation-branch.test.ts`: CT-11, AC-33, FR-125: starts the pair when the current Agent is the third party replying to another Agent's Conversation
- `tests/integration/conversation-branch.test.ts`: CT-11, AC-33, FR-125: lets the last sender bot start its own Conversation after the third-party Agent opens the pair
- `tests/integration/conversation-normal-message.test.ts`: CT-9, AC-33, FR-125: lets the other bot start its own Conversation after a bot replies to a normal message
- `tests/integration/conversation-branch.test.ts`: CT-10, AC-33, FR-125: blocks a third-party reply to an earlier message of another Agent's Conversation
- `tests/integration/conversation-branch.test.ts`: CT-10, AC-33, FR-125: blocks a third-party reply when the other Agent's Conversation with this Agent is inactive
- `tests/integration/conversation-branch.test.ts`: CT-11, AC-33, FR-125: lets a third party start a new pair from the last message sent by the current Agent in another Agent's Conversation
- `tests/integration/conversation-branch.test.ts`: CT-10, AC-33, FR-125: blocks a mirror start when the current Agent already has a Conversation of the same pair in the branch family
- `tests/integration/conversation-runtime-model.test.ts`: CT-10, AC-33, FR-125: checks the same pair only for the current Agent inside Conversations connected by shared messages
- `tests/unit/peer-conversation-branch.test.ts`: CT-10, AC-33, FR-125: blocks a third-party branch when the new pair does not contain this Agent
- 既存のthird-party branch testで、分岐系統に同じpairがなければ新しいConversationを開始できることを確認する
- レビュー記録: `docs/work/reviews/2026-12-23-issue-420.md`

## 保留（2026-12-23）

spec-analyze change（`docs/work/analyze/2026-12-23-420-change.md`）で HIGH が1件出た。

- HIGH: 最後のメッセージの送信者sが現在のAgentではなく、現在のAgentが第三者tとしてpair `{s,t}` の新しいConversationを開始する正例が未実装・未テスト。現在の実装は他のAgentが所有するConversationをまたいで分岐元を解決できず、保存時のpairも最後の送信者を相手にしない。
- ユーザーは「一旦保留し、後ほど例と共に説明する」と指示した。Issue 420は再開待ちとし、mainへはマージしない。
- 今回の依頼分（CT-12・CT-11hの削除、CT-11hの分岐が起きないことのtest、詳細設計の見出し2つと本文の削除）は実装・検証済み。

ユーザーはその後、仕様どおりに第三者Agentが分岐を開始できるよう実装する方針を指示した。第三者Agentの正例を追加し、Issueを再開した。
- spec-analyze: `docs/work/analyze/2026-12-23-420-change.md`
