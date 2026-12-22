---
created_at: 2026-12-01
status: done
type: change
plan: []
requirements: [FR-88, FR-92, FR-94, FR-125, FR-126, FR-127, NFR-10]
requires: agent
---

# 139 会話の再開・turn 上限・cooldown を要件と設計に反映する

元計画：なし（2026-12-01 の会話設計。現行の FR-88 / FR-92 / FR-94 と ADR-26 を変更する）

## Background

現在の bot 間会話は、peer からの reply chain を `message.hop` で打ち切る。
`message.hop` は Message envelope の transport 深さであり、Agent ごとの turn ではない。
Conversation は `active | completed | abandoned` を持ち、`continue | complete | abandon`
の Lifecycle Model で終了するが、会話が未完了のまま残った場合に idle から
再開する経路はない。idle は常に新しい root を作る。

2026-12-01 の会話で、次の方針を決定した。

- **既存の hop を全て削除する**。`message.hop`、`RUNTIME_MAX_HOPS`、`maxHops` を残さない。
- 会話の上限は Agent ごとの outbound turn で数える。
- 即時返信の連鎖は、turn 上限と cooldown で防ぐ。
- 1 Conversation は Agent ごとに最大15 turn。
- 5返信ごとに30分 cooldown を入れ、既存 hop に近い間隔制御を行う。
- episode は導入しない。
- maxTurns / 24時間無活動は terminal とし、再開しない。
- idle から、条件を満たす未完了 Conversation を明示的に再開できる。
- LLM 呼び出しは直接数えない。各 turn は既存 Run 予算で制限し、頻度は cooldown で制限する。

## Dependencies

- なし（#140 / #141 の前提）

## Scope

正の文書と設計メモを更新し、次の仕様を確定する。
実装コード・DB migration は含めない。

### 既存 hop の削除

次をすべて削除する。

- `MessageEnvelope.hop`
- `RUNTIME_MAX_HOPS`
- `maxHops`（AgentCoreInput.limits / Runtime options）
- incoming payload の `transport.hop`
- Discord / Terminal / internal message の hop 設定・復元・監査
- hop 超過による配送拒否
- hop を前提にした test / debug / docs

`message.hop` の代わりに、Conversation の turn と cooldown で
無限連鎖・過剰な LLM 呼び出しを防ぐ。

### Conversation の所有単位

Conversation は Agent ごとに独立した row / counter / status を持つ。
A と B はそれぞれ自分の `outbound_turn_count`、`burst_turn_count`、status を持つ。
片方が `abandoned` になっても、もう片方の row を自動変更しない。

- terminal 状態の共有はしない
- 非対称になった会話は、もう片方の turn 上限 / 24時間 TTL で自然に終了する
- abandoned になった row は再開しない
- abandoned な correlation の inbound で row を active に戻さない

### peer / human の識別

`conversations.counterpart_subject_id` を追加する。
`counterpart_kind` は追加しない。

- peer bot: `agent:<agentId>`
- owner human: `user-main`

上限・cooldown は `agent:` prefix の peer 会話だけに適用する。
human 会話は turn 上限 / burst cooldown の対象外とする。

### 「誰に・どこに返信するか」を決める位置

現行実装では、返信先は Agent Core の前後で次のように決まる。

- inbound direct: Event の source / replyContext で返信先が決まる
- 新規 peer root: `PeerInitiationGate` と Composer が Agent Core 前に peer を決める
- root への reply: Discord の `referencedMessageId` から Conversation を解決する
- idle resume: Runtime が `resumableConversations` を作り、
  Agent Core 前の IdleConversationGate が再開対象を選ぶ。
  Agent Core は内容だけを決める

既存の `PeerInitiationGate` は `message-received` 以外の自律 Event で
新しい peer 会話を始めるかを決める Gate であり、新規メッセージへの返信判定ではない。
idle の resume / initiate / ignore は `IdleConversationGate` に分離し、
non-idle の自律 Event は従来の `PeerInitiationGate` を使う。
`PeerInitiationGate` 自体は変更しない。
新規メッセージへの返信（Observation Gate / direct / `referencedMessageId`）は
既存経路のままで、本 Issue の変更対象ではない。

Agent Core は ID を出さず、候補 index または既存の `recipient` だけを選ぶ。
通常の `respond`（channel / user / 新規 peer）は残す。

### Conversation の状態

状態は次だけにする。`paused` は導入しない。

```text
active     # 会話が開いている。idle から再開可能
completed  # Goal 達成。再開不可
abandoned  # maxTurns / 24時間無活動 / 明示放棄。再開不可
```

`active` は「現在 Run 中」ではなく「未完了で開いている」を意味する。
`last_activity_at` と24時間 TTL で再開可否を判定する。

### カウンタ

- `outbound_turn_count`: その Agent がその Conversation で commit した
  peer 向け outbound 発話数
- `burst_turn_count`: 直近の burst で commit した Conversation 内メッセージ数
- `burst_cooldown_until`: burst 後の cooldown 終了時刻
- `last_activity_at`: 最後の inbound / outbound の commit 時刻
- `resume_count`: 監査用。上限判定には使わない
- `abandoned_reason`: `turn_limit | idle_timeout | manual | goal_abandoned`

### 上限と cooldown

```text
PEER_CONVERSATION_MAX_TURNS=15
  Agent ごとの outbound turn 上限（terminal）

PEER_CONVERSATION_MAX_ACTIVE=3
  Agent ごとの active Conversation 数

PEER_CONVERSATION_RESUME_TTL_MS=86400000
  最後の activity から再開可能な時間。超えたら abandoned

PEER_REPLY_COOLDOWN_MS=60000
  同じ peer への peer 返信 Run の最短間隔

PEER_CONVERSATION_BURST_TURNS=5
  Conversation 内の inbound / outbound 合計が5件になるたびに burst cooldown

PEER_CONVERSATION_BURST_COOLDOWN_MS=1800000
  burst 後の30分 cooldown
```

- `maxTurns` は Agent ごとの outbound 数
- `maxTurns` に到達したら `abandoned`、再開不可
- `burst_turn_count` は Conversation 内の inbound / outbound 合計で増やす
- 5件に到達したら `burst_cooldown_until = now + 30分`、`burst_turn_count = 0`
- burst cooldown 中は peer 返信 / resume を開始しない
- 30分経過後は同じ Conversation を継続できる。hop のように terminal にはしない
- 24時間無活動は `abandoned`。`paused` は作らない

### idle からの再開

idle 前の Gate 入力に、対象 Agent の active Conversation から最大3件の
`resumableConversations` view を渡す。

候補に含める情報:

- peer の自然言語表示名
- goal / mode
- 最後の inbound 本文（短縮）
- 最後の outbound 本文（短縮）
- lastActivityAt
- 残りの turn
- burst / reply cooldown の状態

`resumableConversations` は **Agent Core 前の候補生成**であり、
Agent Core 前の IdleConversationGate が候補を選ぶ。

- root への reply は `referencedMessageId` で対象が一意なので、Agent Core 前に固定できる
- idle の再開候補も、Agent Core 前に IdleConversationGate が選ぶ
- 選ばれた Conversation の goal / mode は保存済みの値を再利用する
- idle の新規 peer は IdleConversationGate の `initiate` と既存 Composer を使う
- 候補を選ばない場合は、これまでどおり channel / user への respond と Tool 利用を許す

Agent Core は Conversation ID / peer ID / correlation を出さない。
返信先は Gate と Runtime が解決する。

### 再開条件

次をすべて満たす場合だけ再開できる。

- Conversation が `active`
- 最後のメッセージが peer からの inbound
- 最後の activity から24時間以内
- 同じ peer の別 active Conversation がない
- `outbound_turn_count < maxTurns`
- `PEER_REPLY_COOLDOWN_MS` を満たす
- `burst_cooldown_until` を過ぎている
- 未解決の問い・約束・関心がある
- 今回の具体的な Desire または新しい経験がある
- 単に返信待ち・礼儀・継続自体を目的にしない

再開時も turn は累積のまま。turn の残量で会話する。

### 新規会話との関係

- IdleConversationGate は、resume 候補がある場合でも新規の peer 会話を選べる
- ただし同じ peer の active Conversation がある場合は、新規 root を作らない
- active Conversation が `PEER_CONVERSATION_MAX_ACTIVE` に達している場合は新規 root を作らない
- resume は新規 root より優先する義務を持たない。IdleConversationGate が候補内容と現在の Self / Mood / Relationship から選ぶ。Agent Core は対象を選ばない

## Out of scope

- DB schema / migration
- Conversation repository / Runtime / Context Loader の実装
- idle skill / Agent Core output schema の実装
- Debug UI の実装
- 既存 Conversation のデータ migration（counter backfill は #140 で行う）

## 差分

| 種別 | ID | 内容 | 文書 |
|---|---|---|---|
| REMOVED | message.hop | Message envelope の hop と transport 復元を削除する | docs/D2/ARCHITECTURE.md, docs/D2/REQUIREMENTS.md, src/ |
| REMOVED | RUNTIME_MAX_HOPS / maxHops | hop 上限設定と Runtime / limits の参照を削除する | docs/D2/REQUIREMENTS.md, src/ |
| MODIFIED | FR-88 | hop を削除し、Conversation の turn / cooldown で連鎖を制御する | docs/D2/REQUIREMENTS.md |
| MODIFIED | FR-92 | idle から既存 Conversation を再開する Action と配送を追加する | docs/D2/REQUIREMENTS.md |
| MODIFIED | FR-94 | Conversation の再開条件、turn 上限、terminal 状態、cooldown を追加する | docs/D2/REQUIREMENTS.md |
| ADDED | FR-125 | Agent ごとの outbound turn / active 数 / TTL を定義する | docs/D2/REQUIREMENTS.md |
| ADDED | FR-126 | idle の resumableConversations と Agent Core 前の IdleConversationGate を定義する | docs/D2/REQUIREMENTS.md |
| ADDED | FR-127 | 通常 cooldown と 5返信ごとの burst cooldown を定義する | docs/D2/REQUIREMENTS.md |
| ADDED | AC-31 | turn / active / TTL / terminal / burst cooldown の境界を Integration test で確認する | docs/D2/REQUIREMENTS.md |
| ADDED | AC-32 | idle の再開候補と resume 条件、ID-free 配送を Unit / Integration test で確認する | docs/D2/REQUIREMENTS.md |
| MODIFIED | NFR-10 | turn、active 数、cooldown、hop 削除後の transport 保証を追加する | docs/D2/REQUIREMENTS.md |
| ADDED | C-73 | Conversation は未完了のまま再開でき、terminal 条件と turn / cooldown 上限を持つ | spec/personal-agent-concept-design-restructured-v2.md |
| MODIFIED | C-09 / C-17 | Conversation の再開を、関係・自律性の既存原則に接続する | spec/personal-agent-concept-design-restructured-v2.md |
| MODIFIED | ADR-26 | Conversation の状態、counter、再開、上限、hop 削除を追記する | docs/D2/ARCHITECTURE.md |
| MODIFIED | Conversation 節 | pause ではなく active + lastActivity + TTL で再開を表現する | docs/D2/AGENT_MOTIVATION_MODEL.md |
| MODIFIED | Conversation test 観点 | turn / cooldown / burst / resume の test を追加する | docs/D2/TEST_STRATEGY.md |
| MODIFIED | Implementation design | resume Gate、counter、上限、hop 削除を追記する | spec/personal-agent-implementation-design-v2.md |

## 影響範囲

検索した語：`FR-88`、`FR-92`、`FR-94`、`NFR-10`、`Conversation`、`conversation`、
`maxHops`、`RUNTIME_MAX_HOPS`、`message.hop`、`transport.hop`、`hop`、`resume`、`paused`、`turn`、`cooldown`

| 場所 | 内容 | 対応 |
|---|---|---|
| docs/D2/REQUIREMENTS.md FR-88 | hop と会話継続の記述 | 更新する（#139） |
| docs/D2/REQUIREMENTS.md FR-92 | peer 配送と新規 root の記述 | 更新する（#139） |
| docs/D2/REQUIREMENTS.md FR-94 | Conversation の Lifecycle / Composer / 継続 | 更新する（#139） |
| docs/D2/REQUIREMENTS.md NFR-10 | hop / rate limit の保証 | 更新する（#139） |
| docs/D2/AGENT_MOTIVATION_MODEL.md Conversation 節 | Conversation の状態と再開 | 更新する（#139） |
| docs/D2/ARCHITECTURE.md ADR-26 | Conversation の正本・Lifecycle | 更新する（#139） |
| docs/D2/TEST_STRATEGY.md Conversation test 観点 | turn / cooldown / burst / resume の test | 更新する（#139） |
| spec/personal-agent-concept-design-restructured-v2.md C-09 / C-17 / C-73 | 会話継続の概念 | 更新する（#139、承認済み方針） |
| spec/personal-agent-implementation-design-v2.md Conversation 節 | resume Gate / counter / hop 削除 | 更新する（#139） |
| src/domain/contracts.ts | MessageEnvelope / transport / limits の hop | #140 で削除する |
| src/application/agent-runtime.ts | hop 検証・increment | #140 で削除する |
| src/config/config.ts | RUNTIME_MAX_HOPS | #140 で削除する |
| src/infrastructure/ui/discord-adapter.ts / terminal-adapter.ts | hop 設定・復元 | #140 で削除する |
| src/infrastructure/persistence/schema.ts conversations | status / counter 列 | #140 で実装する |
| src/infrastructure/persistence/postgres-conversation-repository.ts | counter / TTL / burst | #140 で実装する |
| src/application/conversation-lifecycle.ts | terminal / maxTurns | #140 で実装する |
| src/application/agent-runtime.ts | idle resume / 配送 | #141 で実装する |
| src/infrastructure/persistence/postgres-agent-context-loader.ts | active Conversation の再開読み込み | #141 で実装する |
| skills/idle/SKILL.md | resume 候補と Action | #141 で実装する |
| src/debug-ui/ | Conversation status / counter 表示 | #141 で実装する |
| tests/unit / tests/integration / tests/system | turn / burst / resume / cooldown / hop 削除 | #140 / #141 で実装する |

## 上流への反映

| 文書 | 反映内容 | 状態 |
|---|---|---|
| spec/personal-agent-concept-design-restructured-v2.md | C-73 追加、C-09 / C-17 更新、hop 削除 | 承認済み（2026-12-01 の会話方針） |
| spec/personal-agent-implementation-design-v2.md | resume Gate / counter / hop 削除 | 承認済み（同上） |
| docs/D2/REQUIREMENTS.md | FR-88 / FR-92 / FR-94 / NFR-10 / FR-125〜127 / AC-31〜32 | 更新する |
| docs/D2/ARCHITECTURE.md | ADR-26 | 更新する |
| docs/D2/AGENT_MOTIVATION_MODEL.md | Conversation 節 | 更新する |
| docs/D2/TEST_STRATEGY.md | Conversation test 観点 | 更新する |

## Implementation notes

- Conversation は Agent ごとに独立する。A/B の terminal 状態は共有しない。
- 既存 active Conversation の counter は `conversation_messages` から backfill する。
- 旧 queue / outbox / payload の `hop` は unknown field として無視し、新規 MessageEnvelope から削除する。
- `paused` は状態として持たない。`active` + `last_activity_at` + 24時間 TTL で表現する。
- `episode` は導入しない。
- turn は Agent ごとの outbound 数。交互会話なので、両者合計は最大30 turn。
- `maxTurns` は terminal。到達時は `abandoned` で、`completed` にしない。
- 24時間無活動も `abandoned`。再開条件は「24時間以内」。
- 通常 cooldown 60秒は、同じ peer への peer 返信 Run の最短間隔。
- burst cooldown は Conversation 内の inbound / outbound 合計5件ごとに30分。
  burst 後も Conversation は active のまま。30分後に継続できる。
- cooldown は Outbox 配送遅延ではなく、inbound の Agent Core 前で適用する。
  Queue の `availableAt` が未来の peer message は handler に渡さず、
  他の due message は処理する（head-of-line blocking を避ける）。
- TTL は cooldown 中も進む。
- `resumableConversations` は idle の既存選択肢（通常 respond / 新規 peer / Tool）を
  置き換えず、追加候補として渡す。
- hop は完全に削除する。transport の異常連鎖は、message TTL / attempt /
  rate limit / Conversation の turn と cooldown で扱う。
- `resumableConversations` は IdleConversationGate の入力であり、Agent Core の Action ではない。
- Gate は `resume | initiate | ignore` を返し、Runtime が Conversation / peer / correlation を解決する。
- `resume` は保存済み goal / mode を再利用し、Composer を再度呼ばない。
- peer 側の Observation Gate は通常どおり動く。再開は相手の返信を保証しない。
- 最後が A の outbound の場合は再開しない。最後が peer inbound の場合だけ再開する。

## 実装メモ（完了）

- FR-88 / FR-92 / FR-94 / NFR-10 と FR-125〜127 / AC-31〜32 を更新した。
- ARCHITECTURE / AGENT_MOTIVATION_MODEL / TEST_STRATEGY / spec の C-09 / C-17 / C-73 / implementation design を更新した。
- Conversation は Agent ごとに独立し、human 会話は上限対象外。
- idle は Agent Core 前の `IdleConversationGate` が `ignore | initiate | resume` を選ぶ。
- hop は全廃し、turn / burst cooldown / TTL に置き換える。
- レビュー: `docs/work/reviews/2026-12-01-issue-139.md`。

## Acceptance criteria

- [x] AC-139-1: FR-88 / FR-92 / FR-94 / NFR-10 が新方針に更新されている。
- [x] AC-139-2: FR-125〜127 / AC-31〜32 が追加されている。
- [x] AC-139-3: ARCHITECTURE ADR-26、AGENT_MOTIVATION_MODEL、TEST_STRATEGY が更新されている。
- [x] AC-139-4: spec の C-73 と C-09 / C-17、implementation design が更新されている。
- [x] AC-139-5: 文書から `message.hop` / `RUNTIME_MAX_HOPS` / `maxHops` の現行仕様記述が削除されている。
- [x] AC-139-6: `trace_check` で新規 ERROR がない。

## Tests

- FR-125: documents に turn / active / TTL / terminal の定義があることを text test で確認する。
- FR-126: idle の resumableConversations と IdleConversationGate の条件が文書に反映されていることを確認する。
- FR-127: 通常 cooldown と 5返信ごとの burst cooldown が文書に反映されていることを確認する。
- AC-31 / AC-32: 実装 Issue の test 項目と対応していることを確認する。
- AC-139-5: docs / spec に旧 hop 仕様が残っていないことを text test で確認する。
