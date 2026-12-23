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

## 現在の問題

現在の`conversation_messages`は、同じ外部メッセージについてAgentごとに1行を持ち、次を同じ行に詰め込んでいる。

```text
conversation_messages
  agent_id
  external_message_id
  conversation_id
  parent_external_message_id
  event_id
  run_id
```

そのため、同じメッセージ本文と返信relationがAgentの数だけ複製される。Conversation所属、処理Event/Run、メッセージidentityの責務が混在している。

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

Conversationに属さない通常会話メッセージへの返信は、その通常会話メッセージをrootとする新しい2人会話を開始する。通常会話メッセージはbotとuserのどちらが送信してもよい。通常会話メッセージへ返信するbot、または通常会話メッセージへ返信されたbotが応答する場合に、新しいConversationを開始する。受信した返信Eventから新しいConversationを開始できるのは、返信先の通常会話メッセージが現在のAgent自身の送信したものである場合に限る。通常会話メッセージへbotが返信する経路では、通常会話メッセージの送信元がbotでもuserでもよい。返信先が既存Conversationに属する場合は、そのConversationの参加者と最後のメッセージの規則を適用する。

通常会話メッセージから始まったConversationも、開始後の継続と分岐ではこの規則を使う。

### 分岐の規則

- 新しいConversationへ分岐できるのは、分岐時点の元のConversationの最後のメッセージへの返信だけである
- 元のConversationの参与者が最後のメッセージへ返信した場合は、元のConversationの継続であり、新しいConversationを作らない
- 参与者ではない第三者が最後のメッセージへ返信した場合は、最後のメッセージの送信者と第三者のpairで新しいConversationを開始する。pairは順序を持たない
- 元のConversationと同じpairの新しいConversationへは直接分岐できない
- 同じpairの独立した新しいConversationは、分岐ではないためこの禁止に含まれない（CT-4）
- 別のpairを経由して同じpairのConversationへ再到着することは、直接の分岐ではないため、この禁止に含まれない

### 基本テストケース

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

### 3人のConversation Treeのテストケース

参与者をuser、botA、botBとする。active Conversation数はbot同士の会話だけを数え、userとbotの会話は含めない。

- bot同士の会話は`botA-botB`だけ
- `active=2`は、ここではactiveな`botA-botB`Conversationが2本ある状態
- `user-botA`と`user-botB`は存在してactiveでもよいが、active Conversation数に含めない
- botAのactive数は、botAが所有する`botA-botB`Conversationの数
- botBのactive数は、botBが所有する`botA-botB`Conversationの数
- 以下のテストケースにuser-bot会話が含まれても、active Conversation数の期待値はbot同士の会話だけを数える

3人から作れる2人会話のpairは次のとおり。active Conversation数に含まれるのは`botA-botB`だけである。

- `user-botA` + `user-botB`
- `user-botA` + `botA-botB`
- `user-botB` + `botA-botB`
- 同じpairを2本（同一peerのactive上限が2以上の場合）
  - `user-botA` + `user-botA`
  - `user-botB` + `user-botB`
  - `botA-botB` + `botA-botB`

**CT-3 user-botの2本が独立**

入力:

```text
[user-botA] U1 -> A1 -> U2
[user-botB] U3 -> B1
```

期待:

- 2本の独立したrootがある
- メッセージの共有も返信relationでの接続もない
- 各Conversationがそれぞれのrootを持つ
- user-botAとuser-botBはactiveでも、active Conversation数に含まれない

**CT-4 bot同士の2本が独立**

入力: 同一peerのactive上限が2以上で、`botA-botB`Conversationが2本あり、メッセージを共有しない。

期待:

- 2本の独立したrootがある
- 各Conversationが独立したstatus、counter、cooldownを持つ
- botAとbotBのactive Conversation数はそれぞれ2

**CT-5 最後のメッセージへの返信で新しいConversationを開始**

入力:

```text
[user-botA] U1 -> A1 -> U2 -> A3
                                  └─[botA-botB] B1 -> A2
```

期待:

- `B1`が`botA-botB`のConversation root
- `B1`は`user-botA`の最後のメッセージ`A3`への返信
- `user-botA`は`A3`で終わり、`B1`は`user-botA`に含まれない
- この返信relationの連結成分のrootは`U1`

**CT-6 同じメッセージを両方のrootとして共有**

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

**CT-7 最後のメッセージを次のConversationのrootとして共有**

入力:

```text
[user-botA]: U1（userの通常会話メッセージ） -> A1 -> U2 -> A3 -> U4 -> A5
[botA-botB]: A3(root) -> B1 -> A4

返信relation全体:
U1 -> A1 -> U2 -> A3
                    ├─ U4 -> A5（user-botAの継続）
                    └─ B1 -> A4（botA-botB）
```

期待:

- `U1`が`user-botA`のConversation root
- `A3`が`botA-botB`のConversation root
- `A3`は`botA-botB`の開始時点で`user-botA`の最後のメッセージ
- `A3`は`botA-botB`のroot
- `A3`は2つのConversationに属する
- `botA-botB`の最初の発言者はbotA、次はbotB
- この返信relationの連結成分のrootは`U1`
- `user-botA`は`A3`の後も`U4 -> A5`で継続できる
- `botA-botB`は`A3 -> B1 -> A4`で継続できる
- `A3`の子は`U4`と`B1`に分岐するが、それぞれ別のConversationに属する

**CT-8 最後のメッセージ以外から分岐できない**

入力:

```text
botA -> botB -> botA -> botB
           ├─ 過去のbotBへbotAが返信
           ├─ 過去のbotAへbotBが返信
           └─ 過去のbotBへ第三者Cが返信
```

期待:

- 参与者が、その時点の最後のメッセージでないメッセージへ返信しても、同じConversationのbranchを作らない
- 第三者が、その時点の最後のメッセージでないメッセージへ返信しても、新しいConversationを開始しない
- 最後でないメッセージを新しいConversationのrootにしない
- 参与者が最後のメッセージへ返信した場合は既存Conversationの継続であり、同じpairの新しいConversationを作らない
- 返信先はその時点のConversationの最後のメッセージだけ

**CT-9 3人のConversationを作らない**

入力: user、botA、botBの3人を参与者にするConversationを試みる。

期待:

- 1つのConversationに3人を含めない
- 3人が返信ツリーに現れる場合は、複数の2人会話として現れる

**CT-10 user-botをactive Conversation数に含めない**

入力: botAが`user-botA`と`botA-botB`、botBが`user-botB`と`botA-botB`を持つ。

期待:

- botAのactive Conversation数は1（`botA-botB`）
- botBのactive Conversation数は1（`botA-botB`）
- `user-botA`と`user-botB`はactiveでも数えない
- 2人会話スレッドとしては3本だが、active Conversation数は2ではない

**CT-11 inactiveなConversationの履歴**

入力: 返信relationを持つinactiveなConversationと、activeなConversationがある。

期待:

- inactiveなConversationのメッセージも返信ツリーに表示できる
- active数にはinactiveなConversationを含めない

**CT-12 第三者は最後のメッセージへ返信できる**

入力:

```text
[botA-botB]: A1 -> B1 -> A2 -> B2
[user-botB]: B2(root) -> U1

返信relation全体:
A1 -> B1 -> A2 -> B2
                    ├─ A3（botA-botBの継続）
                    └─ U1（user-botB）
```

期待:

- botAとbotBは、`botA-botB`の途中のメッセージへ返信して分岐できない
- 参与者でないuserは、最後のメッセージ`B2`へ返信して`user-botB`を開始できる
- `B2`は`botA-botB`と`user-botB`の両方に属する
- `B2`は`user-botB`のroot
- `botA-botB`は`A3`で継続できる
- `B2`の子は`A3`と`U1`に分岐するが、それぞれ別のConversationに属する
- 新しいpairは、最後のメッセージの送信者botBと第三者のuserによる`user-botB`
- `user-botB`はactiveでも、active Conversation数に含めない
- 最後のメッセージの送信者がbotAの場合も同じ規則で、第三者のuserは`user-botA`を開始する（CT-19）

### 通常会話メッセージからのConversation開始

通常会話メッセージからの開始だけを主題にするケースは、最初の通常会話メッセージの送信者と最初の返信者で分類する。

| 分類 | 最初の通常会話メッセージ | 最初の返信 | ケース |
|---|---|---|---|
| user-bot | user | bot | CT-6 |
| bot-user | bot | user | CT-13 |
| bot-bot | bot | bot | CT-14 |

既存Conversationの最後のメッセージから新しいConversationを開始するケースは、CT-5、CT-7、CT-12、CT-15〜CT-19で扱う。

**CT-13 Conversation外のbot通常会話メッセージへのuser返信**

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

**CT-14 bot通常会話メッセージへのbot返信**

userの通常会話メッセージへのbot返信はCT-6で扱う。

入力:

```text
[botA-botB] A0（botAの通常会話メッセージ） -> B1（botBの返信）
```

期待:

- `A0`が`botA-botB`のConversation root、`B1`がその子になる
- botBはbotAの通常会話メッセージへ返信できる
- `botA-botB`は2人の参与者を持ち、active Conversation数はbotA-botBだけを数える

### 通常会話メッセージから始まったConversationの分岐

CT-13で始まったConversationでも、最後のメッセージへの返信で新しいConversationを開始できる。分岐時点の最後のメッセージがどの参与者のものかで、新しい2人会話のpairが変わる。

**CT-15 最後のbotAメッセージからbotA-botBを開始**

入力:

```text
[user-botA] A1（botAの通常会話メッセージ） -> U1 -> A2
                                                  ├─ U3 -> A3（user-botAの継続）
                                                  └─ B1 -> A4（botA-botB）
[botA-botB] A2(root) -> B1 -> A4
```

期待:

- `A1`が`user-botA`のConversation root
- `A2`が`user-botA`の最後のメッセージである時点で、`A2`が`botA-botB`のConversation rootになる
- `A2`は2つのConversationに属する
- `user-botA`は`U3 -> A3`で継続できる
- `botA-botB`は`B1 -> A4`で継続できる
- `A2`の子は`U3`と`B1`に分岐するが、それぞれ別のConversationに属する
- `user-botA`はactiveでも、active Conversation数に含めない

**CT-16 最後のuserメッセージからuser-botBを開始**

入力:

```text
[user-botA] A1（botAの通常会話メッセージ） -> U1 -> A2 -> U3
                                                         ├─ A3 -> U4（user-botAの継続）
                                                         └─ B1 -> U5（user-botB）
[user-botB] U3(root) -> B1 -> U5
```

期待:

- `A1`が`user-botA`のConversation root
- `U3`が`user-botB`のConversation rootになる
- `U3`は2つのConversationに属する
- `user-botA`は`A3 -> U4`で継続できる
- `user-botB`は`B1 -> U5`で継続できる
- `U3`の子は`A3`と`B1`に分岐するが、それぞれ別のConversationに属する
- `user-botA`と`user-botB`はactiveでも、active Conversation数に含めない

**CT-17 長く続いた通常会話の最後のuserメッセージからuser-botBを開始**

入力:

```text
[user-botA] A1（botAの通常会話メッセージ） -> U1 -> A2 -> U3 -> A3 -> U4
                                                                     ├─ A5 -> U6（user-botAの継続）
                                                                     └─ B1 -> U5（user-botB）
[user-botB] U4(root) -> B1 -> U5
```

期待:

- `A1`が`user-botA`のConversation root
- `U4`が`user-botA`の最後のメッセージである時点で、`U4`が`user-botB`のConversation rootになる
- `U4`は2つのConversationに属する
- 分岐は会話の長さに依存せず、`user-botA`は`A5 -> U6`で継続できる
- `user-botB`は`B1 -> U5`で継続できる
- `U4`の子は`A5`と`B1`に分岐するが、それぞれ別のConversationに属する
- `user-botA`と`user-botB`はactiveでも、active Conversation数に含めない

### user-botBからbotA-botBへの分岐

**CT-18 user-botBの最初のbotメッセージからbotA-botBを開始**

入力:

```text
[user-botA] A1（botAの通常会話メッセージ） -> U1 -> A2 -> U3
                                                         ├─ A3 -> U4（user-botAの継続）
                                                         └─ B1
                                                             ├─ U5（user-botB）
                                                             └─ A4（botA-botB）
[user-botB] U3(root) -> B1 -> U5
[botA-botB] B1(root) -> A4
```

期待:

- `A1`が`user-botA`のConversation root
- `U3`が`user-botB`のConversation root
- `B1`が`botA-botB`のConversation rootであり、`U3`は`botA-botB`のrootではない
- `U3`は`user-botA`と`user-botB`の両方に属する
- `B1`は`user-botB`と`botA-botB`の両方に属する
- `user-botA`は`A3 -> U4`で継続できる
- `user-botB`は`B1 -> U5`で継続できる
- `botA-botB`は`B1 -> A4`で継続できる
- `user-botA`から`user-botB`への分岐では最後のメッセージの送信者userと第三者botBのpairになり、`user-botB`から`botA-botB`への分岐では最後のメッセージの送信者botBと第三者botAのpairになる
- `user-botA`から`botA-botB`へ直接分岐したのではない
- 3つのConversationのうちactive Conversation数に含めるのは`botA-botB`だけ

### botA-botBからの第三者の分岐

**CT-19 botA-botBの最後のbotAメッセージからuser-botAを開始**

入力:

```text
[botA-botB] A1 -> B1 -> A2
                         ├─ B2（botA-botBの継続）
                         └─ U1（user-botA）
[user-botA] A2(root) -> U1
```

期待:

- `A1`が`botA-botB`のConversation root
- `A2`が`botA-botB`の最後のメッセージである時点で、`A2`が`user-botA`のConversation rootになる
- `A2`は`botA-botB`と`user-botA`の両方に属する
- 新しいpairは、最後のメッセージの送信者botAと第三者のuserによる`user-botA`
- `botA-botB`は`B2`で継続できる
- `user-botA`は`U1`で継続できる
- `A2`の子は`B2`と`U1`に分岐するが、それぞれ別のConversationに属する
- `botA-botB`はactive Conversation数に含めるが、`user-botA`は含めない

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

## 移行

実装では次を行う。

- `messages`、`message_relations`、多対多のConversation所属、`message_processing`を追加する。
- 既存`conversation_messages`からメッセージ、送信者、返信relationをbackfillする。
- Conversation root messageを保存し、既存Conversationは開始メッセージからbackfillする。
- 既存counterの意味を維持し、Agent応答turn counterの名称は実装時に見直す。
- Debug UIのConversation Tree queryを`message_relations`ベースへ変更する。
- Idle Gateの候補生成、payload、Runtime検証、testを更新する。
- 既存のactive / inactive、turn、burst、TTL、cooldownの挙動を維持する。
