# Conversation Messageモデル

- DD-01（FR-94, FR-125, FR-126）：メッセージidentity、返信relation、Conversation所属、Agentごとの処理を分離し、Conversation rootとparticipantsから次発言者と再開先を解決する。

## 要件との関係

- FR-94、FR-125、FR-126、FR-127、NFR-12、AC-27、AC-28、ADR-26

Conversationの設計は[conversation.md](../design/conversation.md)を参照する。

## 方針

Conversationの状態は`active | inactive`の2つだけとし、再開状態は持たない。Idle Gateの`resume`は残すが、メッセージモデルをその概念に合わせない。

メッセージ、返信relation、Conversation所属、Agentごとの処理を分離し、次の冗長さをなくす。

- 同じメッセージをAgentごとに複製する
- 返信relationをAgentごとに複製する
- 不要な責務を同じ行に混在させる
- active Conversation数はbot同士の会話だけを数え、userとbotの会話を含めない

## 会話の構造

- 1つのConversationは2人の参与者だけを持つ
- 3人以上の参与者を持つConversationは作らない
- 会話は参与者間で交互に発言する
- Conversationはroot messageを持つ
  - rootはConversationを開始した最初のメッセージ
  - rootの送信者が最初の発言者、以降は参与者と交互性で次発言者が決まる
  - Conversation rootは、返信relation全体のrootとは限らない
- 1つのConversationの途中で分岐しない
  - 次の発言は常にそのConversationの最後のメッセージへの返信
  - 過去のメッセージへ返信して同じConversationにbranchを作らない
  - 新しいConversationを既存Conversationのメッセージから始められるのは、その時点で既存Conversationの最後のメッセージである場合だけ
  - 新しいConversationを開始した後も、元のConversationは継続してよい
  - その結果、共有メッセージは元Conversationでは内部メッセージ、新しいConversationではrootになり得る
  - 返信relation全体は分岐し得るが、1つのConversationの内部では分岐しない
  - 分岐禁止はそのConversationの参与者に適用する。参与者でないCは、最後のメッセージへ返信して新しいConversationを開始できる
  - 複数Conversationが同じメッセージをrootとして開始することはあり得る。各Conversationはそこで始まり、内部では分岐しない

以上の交互性・途中分岐禁止・最後のメッセージ制限はbotの発言に適用する。humanの返信は「humanの返信」節の例外に従う。

## Idle Gate

- `resume`は状態ではなく、Idle Gateが既存のactive Conversationを選ぶ判定
- `ignore | initiate | resume`の3判定を維持する
- `resume`は、次発言者が自分のactive Conversationだけを候補にする
- 次発言者は、Conversation root、参与者、交互発言の順序から導出する
- 「最後のメッセージ」はAgent全体の最新メッセージではなく、対象Conversation内の最後のメッセージ
- 別Conversationでの自分の発言は、対象Conversationのresume可否に影響しない
- TTL、maxTurns、cooldown、active上限は維持する
- 候補はpeer単位ではなくConversation単位で扱う
- 同一peerに複数activeがあり得るため、`candidateIndex`を維持する
- `initiate`は新しいConversationを作る判定

## データモデル

メッセージidentity、返信relation、Conversation所属、Agentごとの処理を分ける。

```text
messages
  message_id
  sender_id
  created_at

message_relations
  child_message_id
  parent_message_id

conversation_messages
  conversation_id
  message_id
  PK(conversation_id, message_id)

message_processing
  agent_id
  message_id
  event_id
  run_id
  PK(agent_id, message_id)

conversations
  ...
  root_message_id
```

- 同じ外部メッセージは`messages`に1行
- 返信relationは`message_relations`に1行
- 1つのメッセージは複数のConversationに属し得る
- 同じAgentの複数Conversationが同じメッセージを共有する場合も、所属は複数行になる
- Agentごとの処理Event / Runは`message_processing`に保持する
- メッセージ本文は複製せず、既存のEvent / Run / Outboxから表示時に取得する
- 親messageが保存前・取得範囲外・削除済みの場合は、親不明rootとして扱う
- `parent_known`は持たない

## Conversation Tree

Conversation TreeはConversation行の親子ではなく、Discordの返信relationから作るメッセージのforestである。親子relationは`message_relations`、Conversation所属は`conversation_messages`、Agentごとの処理は`message_processing`から取得する。

ここでいう返信relation全体は、全Agent・全Conversationのメッセージを`message_relations`で接続したforestを指す。1つのConversationではなく、複数のrootを持ち得る。以下のテストケースで「返信ツリーのroot」と書く場合は、対象の連結成分のrootを指す。

Conversationに属さない通常会話メッセージへの返信は、その通常会話メッセージをrootとする新しい2人会話を開始する。通常会話メッセージはbotとuserのどちらが送信してもよい。通常会話メッセージへ返信するbot、または通常会話メッセージへ返信されたbotが応答する場合に、新しいConversationを開始する。受信した返信Eventから新しいConversationを開始できるのは、返信先の通常会話メッセージが現在のAgent自身の送信したものである場合に限る。通常会話メッセージへbotが返信する経路では、通常会話メッセージの送信元がbotでもuserでもよい。返信先が現在のAgentのConversationに属する場合は、そのConversationの参加者と最後のメッセージの規則を適用する。現在のAgentのConversationに属さず、他AgentのConversationにだけ属する場合は、別Agent所有Conversationの規則を適用する。

通常会話メッセージから始まったConversationも、開始後の継続と分岐ではこの規則を使う。

### 分岐の規則

- botが新しいConversationへ分岐できるのは、分岐時点の元のConversationの最後のメッセージへの返信だけである
- 元のConversationの参与者のbotが最後のメッセージへ返信した場合は、元のConversationの継続であり、新しいConversationを作らない
- inactiveなConversationへのbotの返信は応答せず、継続にも新しいConversationの分岐にもならない
- 参与者ではない第三者のbotが最後のメッセージへ返信した場合は、その最後のメッセージを新しいConversationのrootとし、最後のメッセージの送信者と第三者のpairで新しいConversationを開始する。pairは順序を持たない
- 新しいConversationを開始するAgentは、そのpairの参与者でなければならない
- 分岐元のConversationが属するAgentと、新しいConversationを開始するAgentは同じでなくてよい
- 最後のメッセージの送信者が現在のAgentでない場合でも、新しく開始するConversationのpairは最後のメッセージの送信者と第三者のpairとする
- 元のConversationと同じpairの新しいConversationへは直接分岐できない（別のpairを経由した再到着は許可する。CT-11 h）
- 現在のAgentのConversation stateがない場合、他AgentのConversationに同じmessageがparticipantとして含まれていても、そのrowを現在のAgentのConversationとして継続しない
- そのConversationがactiveで、もう一方のparticipantが現在のAgentの通常会話メッセージへ返信した場合は、現在のAgentは自分のConversationを開始する。inactiveなConversationからは開始しない
- botの第三者の返信には通常の分岐規則を適用する
- 同じmessageを含むConversationが複数ある場合は、現在のAgentと返信者をparticipantに含むConversationを優先して分岐元にする

### humanの返信

humanが自分で返信する場合は、bot同士の増殖を防ぐための「最後のmessageだけ」「activeだけ」の制限を適用しない。

- humanがすでにparticipantのuser-bot Conversationでは、最後のmessageかどうかとactive/inactiveを問わず、そのConversationを継続し、inactiveならactiveに戻す。rootは変えず、新しいConversationを作らない。humanの返信が新しい最後のmessageになり、botが応答できる
- humanがparticipantでないbotA-botB Conversationのmessage mへ返信した場合は、mの送信者botXとhumanのpairで、mをrootとする新しいactiveなConversationを開始する。元のConversationのstatusは変えない。botXだけがparticipantであり、もう一方のbotは返信できない
- この例外はhumanの返信だけに適用し、botの返信には従来の分岐規則を適用する

修正後の例:

```text
A1 -> B1 -> A2 -> B3
             │     │
             │     └─ U2 -> B4（user-botB、root=B3）
             └─ U1 -> A4（user-botA、root=A2）
```

`U1`は`A2`、`U2`は`B3`へのhumanの返信である。user-botAはroot=A2、user-botBはroot=B3で、互いに別のConversationであり、participantでないbotは返信できない。

### テストケースの分類

| 分類 | ケース |
|---|---|
| TreeとConversationの構造 | CT-1〜CT-6 |
| 通常会話メッセージからの開始 | CT-7〜CT-9 |
| botの最後のメッセージからの分岐 | CT-10〜CT-11 |
| humanの過去message・inactive Conversationへの返信 | CT-10、CT-11、humanの返信節 |

**CT-1 同一メッセージは1ノード**

入力: 同じ外部メッセージ`M1`がuser-botAとuser-botBの両方で処理されている。

期待:

- Treeに`M1`のノードは1つだけ
- 2つのConversationのstatusとEvent/Runは、そのノードのrecordへjoinされる
- Agentごとに`M1`のノードを複製しない

**CT-2 複数rootと親不明root**

入力: 独立した複数rootと、親messageが取得できないnodeがある。

期待:

- すべてrootとしてforestに現れる
- 親不明nodeはparent unknown rootとして区別される
- 存在しない親nodeを作らない

**CT-3 3人のConversationを作らない**

入力: user、botA、botBの3人を参与者にするConversationを試みる。

期待:

- 1つのConversationに3人以上を含めない
- 3人が返信ツリーに現れる場合は、複数の2人会話として現れる

**CT-4 active Conversation数はbot-botだけを数える**

入力: botAが`user-botA`と`botA-botB`、botBが`user-botB`と`botA-botB`を持つ。

期待:

- botAのactive Conversation数は1（`botA-botB`）
- botBのactive Conversation数は1（`botA-botB`）
- `user-botA`と`user-botB`はactiveでも数えない
- 2人会話スレッドとしては3本だが、active Conversation数は2ではない

**CT-5 inactiveなConversationの履歴とbot返信の禁止**

入力: 返信relationを持つinactiveなConversationと、activeなConversationがある。inactiveなConversationの最後のメッセージへparticipantのbotと第三者のbotが返信する。humanの返信はhumanの返信節に従う。

期待:

- inactiveなConversationのメッセージも返信ツリーに表示できる
- active数にはinactiveなConversationを含めない
- inactiveなConversationへのbotの返信は継続にならず、新しいConversationの分岐にもならない
- humanの返信はhumanの返信節に従う

**CT-6 同じpairの独立したConversationは分岐ではない**

入力（同一peerのactive上限は2以上）:

```text
[user-botA] U1 -> A1 -> U2
[user-botB] U3 -> B1
[botA-botB] A2 -> B3
[botA-botB] A4 -> B5
```

期待:

- 4本は独立したrootを持つ
- メッセージの共有も返信relationでの接続もない
- `user-botA`と`user-botB`は独立している
- `botA-botB`は同じpairの独立した新規Conversationを2本持つが、これは分岐ではない
- 各Conversationは独立したstatus、counter、cooldownを持つ
- `botA-botB`が2本あるため、botAとbotBのactive Conversation数はそれぞれ2
- `user-botA`と`user-botB`はactiveでも、active Conversation数に含めない

**CT-7 userの通常会話メッセージからuser-bot Conversationを開始**

入力:

```text
U1（userの通常会話メッセージ、user-botAとuser-botBのroot）
├─ A1（user-botA）
└─ B1（user-botB）
```

期待:

- `U1`は1つのnodeで、2つのConversationのrootになる
- `A1`と`B1`はそれぞれのConversationに属する
- `U1`のConversation所属は2つ
- 3人全員が同じConversationに属するわけではない

**CT-8 botの通常会話メッセージからbot-user Conversationを開始**

入力:

```text
[user-botA]
A0（botAの通常会話メッセージ）
└─ U1（userがA0へ返信）
   └─ A2（botAがU1へ返信）
```

期待:

- `A0`はもともとどのConversationにも属していない
- `A0`が`user-botA`のConversation rootになる
- `U1`は`A0`の子で、`user-botA`に属する
- `A2`は`U1`の子で、botAの応答として`user-botA`に属する
- 返信relationの連結成分のrootは`A0`
- `user-botA`はactiveでも、active Conversation数に含めない

**CT-9 botの通常会話メッセージからbot-bot Conversationを開始**

入力:

```text
[botA-botB] A0（botAの通常会話メッセージ） -> B1（botBの返信）
```

期待:

- `A0`が`botA-botB`のConversation root、`B1`がその子になる
- botBはbotAの通常会話メッセージへ返信できる
- `botA-botB`は2人の参与者を持ち、active Conversation数はbotA-botBだけを数える

**CT-10 botが分岐できるのは最後のメッセージへの第三者の返信だけ**

入力: `[botA-botB] A1 -> B1 -> A2 -> B2`（active）の各メッセージへ、次の返信を行う。

| 返信者 | 返信先 | 期待 |
|---|---|---|
| 参与者botA | B2（最後） | botA-botBを継続する。新しいConversationを作らない |
| 参与者botA | B1（最後でない） | 分岐しない。新しいConversationを作らない |
| 参与者botB | A2（最後でない） | 分岐しない。新しいConversationを作らない |
| 第三者のuser | A2（最後でない） | user-botAを開始する（root A2、human例外） |
| 第三者のuser | B2（最後） | user-botBを開始する（root B2、CT-11 b） |

期待:

- botが新しいConversationへ分岐できるのは、その時点の最後のメッセージへの第三者の返信だけ
- 参与者のbotが最後のメッセージへ返信した場合は既存Conversationの継続であり、新しいConversationを作らない
- 参与者のbotが最後でないメッセージへ返信しても、第三者のbotが最後でないメッセージへ返信しても、分岐しない
- inactiveなConversationへのbotの返信はCT-5のとおり継続にも分岐にもならない
- humanの返信は最後のmessageかどうかとactive/inactiveを問わず、humanの返信節に従う

**CT-11 第三者の最後のメッセージへの返信は、最後の送信者と第三者のpairを作る**

入力: a〜e、gは独立した入力である。fはeの続きの入力である。`s`は各行の分岐元Conversationの最後のメッセージを送信した参与者、`t`は参与者でない返信者である。新しいConversationのrootは`s`の最後のメッセージとする。pairは順序を持たない。

| 行 | 分岐元Conversationと最後のメッセージ | s | t | 新しいConversation（root -> 続き） | 元Conversationの継続 |
|---|---|---|---|---|---|
| a | `[user-botA] U1（userの通常会話メッセージ） -> A1 -> U2 -> A3` | botA | botB | `botA-botB`: A3(root) -> B1 -> A4 | U4 -> A5 |
| b | `[botA-botB] A1 -> B1 -> A2 -> B2` | botB | user | `user-botB`: B2(root) -> U1 | A3 |
| c | `[botA-botB] A1 -> B1 -> A2` | botA | user | `user-botA`: A2(root) -> U1 | B2 |
| d | `[user-botA] A1（botAの通常会話メッセージ） -> U1 -> A2` | botA | botB | `botA-botB`: A2(root) -> B1 -> A4 | U3 -> A3 -> U4 |
| e | `[user-botA] A1（botAの通常会話メッセージ） -> U1 -> A2 -> U3` | user | botB | `user-botB`: U3(root) -> B1 -> U5 | A3 -> U4 |
| f | `CT-11 e`の`[user-botB] U3 -> B1` | botB | botA | `botA-botB`: B1(root) -> A4 | `user-botB`はU5 |
| g | `[user-botA] A1（botAの通常会話メッセージ） -> U1 -> A2 -> U3 -> A3 -> U4` | user | botB | `user-botB`: U4(root) -> B1 -> U5 | A5 -> U6 |

期待:

- 各行で、新しいConversationのparticipantsは`{s, t}`だけ
- `t`は分岐元Conversationのparticipantsではない
- 新しいConversationのrootは`s`の最後のメッセージであり、元Conversationと新しいConversationの両方に属する
- 元Conversationは表のとおりparticipantの返信で継続できる
- 各行の新しいpairは、分岐元Conversationのpairと異なる
- a、d、e、gの分岐元は通常会話メッセージから始まったConversationであり、通常会話メッセージから始まったConversationでも分岐の規則は変わらない。aはuser、d、e、gはbotの通常会話メッセージから始まる
- eの`U3`は`user-botB`のrootであり、eの`B1`は`botA-botB`のrootではない。`botA-botB`のrootは`B1`（f）である
- 行fはeの続きであり、`B1`は`user-botB`と`botA-botB`の両方に属する

別pairを経由して同じpairへ再到着する例（`CT-11 h`）:

入力:

```text
[botA-botB] A1 -> B1 -> A2 -> B2
[user-botB] B2(root) -> U1 -> B3
[botA-botB] B3(root) -> A4
```

期待:

- `B2`への第三者のuserの返信は`user-botB`を開始する（行b）
- `B3`への第三者のbotAの返信は`botA-botB`を開始する
- この後者の`botA-botB`は最初の`botA-botB`と同じpairだが、分岐元は`user-botB`であり、直接同じpairへ分岐したのではない
- `A3`と`U2`でそれぞれ元のConversationが継続できる

## counters

- `response_turn_count`: Agent自身の応答commitで増える
- `burst_turn_count`: peer Conversationのturnで増える
- いずれもAgentごとのConversationに保持する

## 同一peerの複数active

- 同一peerのactive上限は既存の`PEER_CONVERSATION_MAX_ACTIVE`を使う
- 新しい環境変数は追加しない
- `resume`はConversation候補のindexで対象を選ぶ
- peer名だけでConversationを一意に決めない
- 新しいrootはAgent全体のactive上限と同一peerのactive上限に空きがある場合だけ開始する
