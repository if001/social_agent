# ConversationとConcernの設計

- D-54：ConversationはConcernに所有されず、複数のEventを束ねる会話文脈として並行し、Agentごとにactive | inactiveを持つ。

## 要件との関係

- FR-94、FR-125、FR-126、FR-127、AC-33、NFR-10

## 位置づけ

ConversationはConcernの子ではなく、複数Eventを束ねる並行可能な会話文脈である。ConversationはGoalとmodeを持たず、statusはactive | inactiveだけを持つ。Conversation Lifecycleは意味的な終了状態を持たない。メッセージの保存構造は[Conversation Messageモデル](../detailed-design/conversation-message-model.md)を参照する。

> 注記: この文書の「旧設計の記録」と付いた節は、Conversation Goal / modeを削除した経緯と当時の設計を残すための履歴である。現行設計は「位置づけ」「active / inactive」「Conversation Lifecycleと返信」に従う。

## レイヤー

```mermaid
flowchart TB
  Concern["Concern<br/>今、長期的に向き合っている関心"]
  Conversation["Conversation<br/>複数Eventを束ねる会話文脈"]
  Event["Event<br/>返信・idle・scheduled-taskなど"]
  Desire["Desire<br/>そのEventでの具体的な方向"]

  Concern -->|"方向づけ"| Conversation
  Conversation --> Event
  Event --> Desire
```

```text
Concern:
  長期的な関心の方向

Conversation:
  誰と、どのスレッドで話しているかの文脈
  複数のEventから構成される

Event:
  1回の返信、idle、scheduled-taskなど

Desire:
  そのEventで何を目指すか
```

## ConcernとConversationは所有関係ではない

ConcernとConversationは直交する。

```text
1つのConcern
  → 複数のConversationで扱える

1つのConversation
  → 複数のConcernや話題に触れられる
```

例:

```text
Concern:
  論文の内容への関心

Conversation A:
  論文についての会話

Conversation B:
  日常会話

Conversation C:
  別の相手との論文の会話
```

ConversationはConcernを進める必要はない。
日常会話のConversationが並行して進んでもよい。

ConcernがConversationを所有するのではなく、
Concernの方向がEventのDesire選択へ影響する。

## Conversationは並行する

Conversationは複数同時に進行できる。

```text
active:
  論文のConversation
  日常会話のConversation
  別の相手とのConversation
```

ただし、並行数には上限がある。

```text
Agent全体のactive上限:
  PEER_CONVERSATION_MAX_ACTIVE

同一peerに複数activeがあり得る。resume候補はConversation単位で、同一peerに複数ある場合はcandidateIndexで選ぶ。
```

無制限に並行できるわけではない。

## active / inactive

Conversationのstatusは、意味的な終了状態ではなく、
同時進行の制御に使う。

```text
active:
  進行中のConversation
  active枠を消費する
  条件を満たせば返信できる

inactive:
  返信不可
  active枠を消費しない
  履歴としては残る
```

推奨するstatus:

```text
active | inactive
```

`completed` / `abandoned`は持たない。

### inactiveになる条件

```text
- maxTurnsに到達した
- lastActivityAtからPEER_CONVERSATION_RESUME_TTL_MSを超えた
```

### activeと返信可否は同じではない

activeでも、一時的に返信できない場合がある。

```text
active
  かつ cooldown外
  かつ turn数が上限未満
  かつ TTL内
  → 返信可能
```

cooldownはstatusをinactiveにしない。
cooldownは一時的な実行制御である。

### 旧実装との差分（履歴）

この節は旧実装との差分の記録である。現在は上記の`active | inactive`仕様へ移行済みである。

設定名は現行の用途でも使う。

```text
PEER_CONVERSATION_RESUME_TTL_MS
既定値: 86,400,000 ms = 24時間
```

active期限にも同じ値を使うなら、
`PEER_CONVERSATION_ACTIVE_TTL_MS`への改名を検討する。

## 旧設計の記録：Conversation Goalとmodeの削除

### 旧設計の構造

```text
Conversation Goal:
  この会話で成し遂げたいこと

mode:
  Goalをどの方向へ進めるか

Conversation Lifecycle:
  Goal達成・関心喪失から
  active / completed / abandonedを決める
```

### 問題

Goalは、ConcernとDesireの間に作られた重複した層になっている。

```text
Goal:
  会話全体の目的

Concern:
  長期的な関心

Desire:
  Eventごとの焦点
```

GoalがConcernを言い換えたものになると、
ConcernとGoalが食い違う。

```text
Concern:
  論文の比較

Conversation Goal:
  Memory保存の確認

Desire:
  Memory保存の可否を調べる
```

また、Goalが抽象的で達成条件を持たないため、
`completed`になりにくい。

```text
Goalが満たされない
  → continue
  → maxTurns
  → abandoned

返信しない
  → abandoned
```

結果として、Conversation Lifecycleは
「最大ターン」か「返信停止」でしか終わらない。

### 削除対象

```text
Conversation Goal
Conversation mode
Conversation Goal Composer
conversation_goal_compositions
Goal達成によるcomplete / abandon判定
ConversationLifecycle.transition
completedAt
abandonedReason
```

### 残すもの

```text
conversation id
thread key
participants
startedAt
lastActivityAt
turn count
cooldown
status = active | inactive
messages
```

## 旧設計の記録：skill / promptからのGoal・mode削除

Conversation Goalとmodeを削除する方針に合わせ、
skillとpromptからもGoal/modeの文言を削除する。

### 残すGate

判断を担うGateは残す。

```text
ObservationGate
PeerInitiationGate
IdleConversationGate
```

これらはConversation Goal/modeを作るためではなく、
次の判断を担う。

```text
- 観測した投稿へ反応するか
- 新しい会話を始めるか
- 既存のConversationを続けるか
- どの相手・threadを選ぶか
```

### Agent Core prompt

削除する記述:

```text
conversation: 現在のConversation Goalとmode
Goalに沿ってrespondの目的と範囲を決める
conversationが今回のEventと関係するか確認する
```

代わりに、現在のEvent、Desire/DesirePolicy、histories、Self、
Relationship、availableToolsからrespondを決める。

### Desire Selector prompt

削除する入力層・判断:

```text
conversation: 現在のConversation Goalとmode
Goalとmodeを分けて確認する
modeごとのintention候補
mode単独でintentionを決めない
modeとmotiveKindの二重加点
Event・Goal・Relationshipの優先順位
```

代わりに、次の層でDesireを決める。

```text
Event
currentConcern
histories
Self
Relationship
EmotionEpisode
predictionContext
substrateBoundary
```

### Goal/mode専用prompt

次のpromptはComposer/Lifecycleの削除とともにファイルごと削除する。

```text
conversation-goal-model.ts
conversation-lifecycle-model.ts
```

Conversation Memory検索のpromptからもGoalへの言及を削除し、
Conversationの履歴・Concern・Eventを検索条件にする。

### skill

現在のskillにConversation Goal/modeを前提とする記述はない。
今後skillを追加するときも、Goal/modeを判断条件にしない。

### Debug UI

Goal/mode/Composition/完了理由の表示を削除する。
Conversationはthread、participants、status、lastActivityAt、
turn count、cooldownだけを表示する。

## 旧設計の記録：話題選択

Goalを削除すると、Eventごとの話題は次で決まる。

```text
Concern
Event
histories
Desire
DesirePolicy
```

例:

```text
Concern:
  論文の主張と根拠を比較して理解する

Event:
  「Memoryに保存される？」と聞かれる

Desire:
  focus: 論文の比較を進めるための保存確認
  intention: verify
```

Memory保存の確認は話題そのものではなく、
Concernを進めるための手段である。

Desire Selectorは、Goalではなく、
Concern・Event・historiesから今回の焦点を決める。

## Conversation Lifecycleと返信

Conversation Lifecycleの意味的な終了判定は持たず、
active枠の管理とinactive化だけを行う。

```text
active:
  - 進行中
  - active枠を消費
  - 返信可能条件を満たせば継続

inactive:
  - maxTurns到達
  - TTL超過
  - active枠を解放
  - botは返信には再利用しない。humanは返信できる
```

同じConcernの話題を後日また扱う場合は、
その時点の新しいEventから別のConversationが作られる可能性がある。
これは強制ではなく、Concernが継続している場合の選択肢である。

```text
論文Conversation 1:
  maxTurns到達
  → inactive

その後、新しいroot、通常会話メッセージへの返信、またはidle Eventから
論文についてのConversation 2が始まる
  → Conversation 2は独立した新しいConversation
```

これはConversation 1の再開でも、引き継ぎでもない。
同じConcernを背景にした別のConversationである。

### 通常会話メッセージへの返信

Conversationに属さない通常会話メッセージへの返信は、その通常会話メッセージをrootとする新しい2人会話を開始する。通常会話メッセージはbotとuserのどちらが送信してもよい。botが通常会話メッセージへ返信する場合も、userがbotの通常会話メッセージへ返信してbotが応答する場合も、新しいConversationを開始する。受信した返信Eventから新しいConversationを開始できるのは、返信先の通常会話メッセージが現在のAgent自身の送信したものである場合に限る。通常会話メッセージへbotが返信する経路では、通常会話メッセージの送信元がbotでもuserでもよい。

### inactive Conversationへの返信

botはinactive Conversationには返信できない。

```text
inactive Conversationへのbotの返信
  → 応答しない
  → 新しいConversationも開始しない
```

humanはinactive Conversationにも返信できる。humanがparticipantのuser-bot Conversationなら、そのConversationをactiveに戻して継続する。humanがparticipantでないbotA-botB Conversationなら、返信先messageの送信者とhumanのpairで、そのmessageをrootとする新しいactiveなConversationを開始し、元のConversationのstatusは変えない。

botはinactive Conversationへの返信を契機に新しいConversationを作らない。
新しいConversationは、新しいroot、通常会話メッセージへの返信、idle Eventなどから開始する。

同じConcernの話題であっても、
旧Conversationの履歴・turn数・cooldownを引き継がない。
必要ならMemoryとConcernを参照し、
新しいConversationとして最初から始める。

## 旧設計から現行設計への影響範囲（履歴）

| 対象 | 変更 |
|---|---|
| `conversations.goal` | 削除 |
| `conversations.mode` | 削除 |
| `conversations.status` | `active \| inactive`へ変更 |
| `completed_at` / `abandoned_reason` | 削除 |
| `conversation_goal_compositions` | 削除 |
| Conversation Goal Composer | 削除 |
| Conversation Lifecycle | 意味判定を削除。active枠・inactive化のみ残す |
| Desire Selector | Goal/modeを入力から削除 |
| Agent Core | Goal/modeを入力から削除 |
| IdleConversationGate | Goal/modeではなく、thread・participant・履歴・active枠で判断 |
| inactive Conversationへのbotの返信 | 応答しない。新しいConversationも開始しない |
| inactive Conversationへのhumanの返信 | participantなら同じConversationをactiveに戻して継続、participantでなければ送信者との新しいuser-bot Conversationを開始 |
| Debug UI | Goal/mode/完了理由を削除。active/inactive、最終活動、turn数、cooldownを表示 |

## 未決事項（旧設計時点の記録）

1. human ConversationにもTTLを適用するか。現状のTTLはpeer向け。
2. `PEER_CONVERSATION_RESUME_TTL_MS`をactive期限として改名するか。
3. inactive化を書き込み時に行うか、読み取り時に期限切れを判定するか。
4. active枠の上限をpeer以外にも適用するか。
5. Debug UIのConversation Treeで、同一スレッド内のConversation境界をどう表示するか。

## 結論

```text
Concern:
  長期的な関心の方向

Conversation:
  複数Eventを束ねる会話文脈
  複数同時に存在できる
  Concernを進める必要はない

Event:
  1回の出来事

Desire:
  Event内の具体的な方向
```

ConversationはConcernの子ではなく、
Concernと直交する並行文脈である。

Conversationのstatusは`active | inactive`だけを持ち、
active枠の制御に使う。

Conversation Goalとmodeは、
ConcernとDesireの間の重複した層として削除する。
Conversation Lifecycleの意味的な完了・放棄判定も不要になる。
