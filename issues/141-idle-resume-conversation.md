---
created_at: 2026-12-01
status: done
type: feature
plan: []
requirements: [FR-92, FR-94, FR-126, FR-127]
requires: agent
dependencies: [140]
---

# 141 idle から未完了 Conversation を再開する

元計画：なし（#139 の決定、#140 の counter / TTL を使う）

## Background

#140 で Conversation は Agent ごとの turn / active 数 / 24時間 TTL を持つ。
本 Issue は、idle が未完了 Conversation を限定された候補から選び、
既存の correlation と peer を保ったまま会話を再開できるようにする。

現在の idle は常に新しい root を作る。Conversation が active のまま残っていても、
idle からその会話を選ぶ経路がない。

## Dependencies

- #139（要件・設計）
- #140（counter / TTL / active 数）

## Scope

### Agent Core 前の IdleConversationGate

`PeerInitiationGate` は新規メッセージ用ではなく、`message-received` 以外の
自律 Event で新規 peer 会話を始めるかを決める Gate である。
本 Issue では idle 専用の `IdleConversationGate` を追加し、
`resume | initiate | ignore` を一度に決める。
non-idle の自律 Event は従来の `PeerInitiationGate` を維持する。
`PeerInitiationGate` 自体は変更しない。

idle のときだけ、Runtime が `resumableConversations` を最大3件作る。
これは Agent Core の入力ではなく、**Agent Core 前の Gate の入力**である。

```ts
type ResumableConversation = {
  peerName: string;
  goal: string;
  mode: "inquiry" | "share" | "play" | "know-peer";
  lastInbound: string;
  lastOutbound: string;
  lastActivityAt: string;
  remainingTurns: number;
  burstRemaining: number;
  cooldownUntil?: string;
  burstCooldownUntil?: string;
};
```

- Conversation ID / Agent ID / Discord ID / correlation は含めない
- 候補は `active` かつ24時間以内、maxTurns 未満、cooldown 外
- `counterpart_subject_id` が `agent:` で始まる peer 会話だけ
- 同じ peer の active が1件だけになるよう選ぶ
- 候補は最大3件。並び順は lastActivityAt の新しい順

idle 専用の `IdleConversationGate` が次のいずれかを返す。

```ts
type ConversationRouteDecision =
  | { decision: "ignore"; reason: string }
  | { decision: "initiate"; peerName: string; reason: string }
  | { decision: "resume"; candidateIndex: number; reason: string };
```

- `ignore`: これまでどおり channel / user への respond と Tool 利用を許す
- `initiate`: 既存の Composer で新規 peer 会話を開始
- `resume`: 選ばれた Conversation の保存済み goal / mode を再利用する
- Gate は ID を出さない。`candidateIndex` は候補順だけを指す
- Runtime が Conversation / peer / correlation / reply 先を解決する
- Agent Core は返信内容だけを決める。`resume-conversation` Action は追加しない

### Gate の監査

idle ごとの Gate 判断を `conversation_route_decisions` に保存する。

- `eventId`（primary key）
- `agentId`
- `decision`: `ignore | initiate | resume`
- `candidateIndex`（resume のときだけ）
- `peerName`（initiate / resume のときだけ）
- `reason`
- `modelCalls`
- `retrievalCount`
- `failureReason`
- `createdAt`

- Gate 失敗時は `ignore` として通常の Agent Core に進み、`failureReason` を残す
- `initiate` の Goal は既存の `conversation_goal_compositions` にも記録する
- `resume` は Composer を呼ばないため、route decision だけを記録する
- Agent Core / モデルには route decision の ID を渡さない

### Runtime

`resume` を受けたら、commit 前に次を検証する。

- 候補 index が存在する
- Conversation が `active`
- 最後のメッセージが peer からの inbound（A の outbound が最後なら再開しない）
- 自分の Conversation row が `active`（peer 側の row は独立して扱う）
- lastActivity から24時間以内
- `outbound_turn_count < maxTurns`
- 同じ peer の別 active Conversation がない
- `PEER_REPLY_COOLDOWN_MS` を満たす
- `burst_cooldown_until` を過ぎている
- 現在の Event が idle
- Agent Core の Desire が具体的である

commit 時:

- 既存 Conversation の `last_event_id` / `last_activity_at` を更新
- `outbound_turn_count += 1`
- `burst_turn_count += 1`
- 5件に到達したら `burst_cooldown_until = now + 30分`、`burst_turn_count = 0`
- Conversation を `active` のまま維持
- outbound Conversation Message を保存
- `correlationId` を既存 Conversation から引き継ぐ
- `counterpart_subject_id` から peer を解決する
- 最後の inbound Conversation Message の external message ID に reply する
- 返信先がない場合だけ allowlist peer への mention を使う

### Context Loader

- idle Event の場合だけ resumable Conversation を最大3件読む
- `conversations.counterpart_subject_id` と最後の inbound Event から peer subject と表示名を解決する
- 最後の inbound / outbound は保存済み本文を短く切る。要約 LLM は使わない
- 未解決性は Goal と最後の inbound 本文から Agent が判断する。全履歴は渡さない
- 24時間を超えた Conversation は #140 の `expireStale` で `abandoned` にしてから除外する

### idle skill / prompt

- IdleConversationGate が、新規 peer / 通常メッセージ / resume の対象を Self / Mood / Relationship / 未解決性から選ぶ
- Agent Core は選ばれた対象の返信内容だけを決める
- resume 候補があることは返信義務ではない
- 単に返信待ち・礼儀・継続自体を理由に resume しない
- 同じ peer の active Conversation がある場合は新規 root を作らない
- Gate が `resume` を選んだ場合だけ、保存済み Goal で Agent Core を実行する

### Debug UI

- Conversation の status / counter / lastActivity / TTL / abandonedReason を表示する
- idle の resumable 候補と、IdleConversationGate の resume decision / commit 結果を表示する

## Out of scope

- 新規 Conversation の作成経路の変更
- #140 の counter / TTL 実装
- peer/observed の Observation Gate の変更
- 複数 Agent をまたぐ共有 Conversation 状態

## Implementation notes

- IdleConversationGate の resume 候補は入力順の index でだけ指定する。
- peer は Conversation の直近 Message / Event subject から解決する。
  Conversation 表に peer 列を追加しない。
- 新規 root と resume は同時に作らない。1 Event 1 Action の既存規則を維持する。
- resume の配送は既存 Conversation の correlation を引き継ぐ。
- peer 側は通常の `message-received/peer/direct` として受け取り、
  Observation Gate / Agent Core / Conversation Lifecycle を通る。
- 相手の返信は保証しない。返信が来なければ24時間後に #140 の TTL で `abandoned`。
- `no-external-action` では Conversation を閉じない。
- IdleConversationGate は idle 以外では resume decision を出せない。
- Debug UI では候補 index ではなく、解決後の peer / goal / lastActivity を表示する。

## 実装メモ（完了）

- idle 前の `IdleConversationGate` が `ignore | initiate | resume` を選ぶ。
- `resume` は保存済み Goal / mode / counterpart / replyTo を復元する。
- `initiate` は既存 Composer に接続する。
- `conversation_route_decisions` に判断を監査する。
- Debug UI に counter と Gate 判断を表示する。
- レビュー: `docs/work/reviews/2026-12-01-issue-141.md`。

## Acceptance criteria

- [x] AC-141-1: idle 前の Gate 入力に最大3件の ID-free `resumableConversations` が入る。
- [x] AC-141-2: idle 以外では IdleConversationGate が resume を選べない。
- [x] AC-141-3: resume 条件を満たす場合だけ既存 Conversation が継続される。
- [x] AC-141-4: resume で turn / burst が増え、既存 correlation / peer が維持される。
- [x] AC-141-5: 24時間超・maxTurns 到達・burst cooldown 中・同一 peer active の場合は resume できない。
- [x] AC-141-6: 相手の Observation Gate を迂回せず、返信を強制しない。
- [x] AC-141-7: Debug UI で status / counter / resume 結果を確認できる。
- [x] AC-141-8: `tsc` / unit / integration / system / evaluation / trace が通る。

## Tests

- FR-126: idle 前の Gate の resumable view が最大3件で、ID / correlation を含まない Unit test。
- FR-126: resume 条件の境界（24時間、turn 15、active 3）の Integration test。
- FR-126: Gate の candidate index 範囲外・stale・他 peer active の拒否 test。
- FR-126: resume 後に既存 correlation / peer / goal が維持される Integration test。
- FR-127: 通常 cooldown / burst cooldown 中は resume できない test。
- FR-92: resume の配送が peer allowlist / reply 解決を通る System test。
- FR-94: peer 側が Observation Gate を通り、`ignore | engage` を選べる test。
- AC-141-7: Debug UI の Conversation 表示 test。
- FR-126: Gate の ignore / initiate / resume が `conversation_route_decisions` に記録される test。
- FR-126: Gate 失敗時に ignore として通常 Agent Core に進む test。
