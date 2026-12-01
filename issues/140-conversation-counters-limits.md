---
created_at: 2026-12-01
status: done
type: change
plan: []
requirements: [FR-94, FR-125, FR-127, NFR-10]
requires: agent
dependencies: [139]
---

# 140 hop を全廃し、Conversation の turn カウンタ・上限・cooldown を実装する

元計画：なし（#139 の決定に従う）

## Background

#139 で、既存の hop を全て削除し、Conversation は Agent ごとの outbound turn と
cooldown で制御する方針を決めた。
本 Issue は、MessageEnvelope / Runtime / Adapter / config から hop を完全に削除し、
Conversation の counter、上限、burst cooldown、TTL を実装する。
idle からの再開 UI / Action は #141 で実装する。

## Dependencies

- #139（要件・設計）

## Scope

### 既存 hop の完全削除

次をコード・test・設定・文書から削除する。

- `MessageEnvelopeSchema.hop`
- `MessageEnvelope.hop` / `IncomingPayload` の hop
- `AgentCoreInput.limits.maxHops`
- `AgentRuntimeOptions.maxHops`
- `RUNTIME_MAX_HOPS` の config / env
- incoming payload の `transport.hop`
- Discord / Terminal / internal message の hop 設定・復元・監査
- hop 超過による配送拒否
- hop を前提にした test / fixture / debug 表示 / docs

### DB

`conversations` に次を追加する migration を作る。
既存 active Conversation の counter は `conversation_messages` の direction から backfill する。

- `outbound_turn_count integer not null default 0`
- `burst_turn_count integer not null default 0`
- `burst_cooldown_until timestamptz`
- `last_activity_at timestamptz`（既存会話は `updated_at` で backfill）
- `counterpart_subject_id text`（既存会話は最後の inbound Event から backfill）
- `reply_cooldown_until timestamptz`
- `outbound_turn_count` / `burst_turn_count` は既存 `conversation_messages` から backfill
- `resume_count integer not null default 0`
- `abandoned_reason text`

status の CHECK は `active | completed | abandoned` のまま。
`paused` は追加しない。

### カウンタ更新

Conversation Message を commit したとき:

- inbound / outbound とも:
  - `burst_turn_count += 1`
  - `last_activity_at = event.occurredAt`
- outbound の peer 向け発話だけ:
  - `outbound_turn_count += 1`
  - `reply_cooldown_until = now + PEER_REPLY_COOLDOWN_MS`
- `burst_turn_count >= PEER_CONVERSATION_BURST_TURNS` に到達したら:
  - `burst_cooldown_until = now + PEER_CONVERSATION_BURST_COOLDOWN_MS`
  - `burst_turn_count = 0`
- `maxTurns` 到達時:
  - `status = abandoned`
  - `abandoned_reason = turn_limit`

### 上限と cooldown

- `PEER_CONVERSATION_MAX_TURNS`（既定 15）: Agent ごとの outbound turn
- `PEER_CONVERSATION_MAX_ACTIVE`（既定 3）: Agent ごとの active Conversation
- `PEER_CONVERSATION_RESUME_TTL_MS`（既定 86,400,000）: 24時間
- `PEER_REPLY_COOLDOWN_MS`（既定 60,000）: 同じ peer への通常返信の最短間隔
- `PEER_CONVERSATION_BURST_TURNS`（既定 5）: Conversation 内の inbound / outbound 合計
- `PEER_CONVERSATION_BURST_COOLDOWN_MS`（既定 1,800,000）: burst 後の30分

`maxTurns` 到達は terminal。`abandoned` にして再開不可。
burst cooldown は terminal ではなく、30分後に継続できる。

### TTL

- 最後の activity から24時間を超えた `active` Conversation は `abandoned`
- `abandoned_reason = idle_timeout`
- TTL 判定は `expireStale(agentId, now)` に集約し、
  Context Loader / idle の再開候補取得前に呼ぶ
- バックグラウンド専用 scheduler は追加しない

### active 数

- 新規 Conversation を作成するとき、Agent の `active` が
  `PEER_CONVERSATION_MAX_ACTIVE` 以上なら作成しない
- 同じ peer の active Conversation が既にある場合は新規 root を作らない
- 既存 active Conversation の継続・再開は active 数を増やさない
- 作成と active 数判定は同一 transaction で行う

### Queue の cooldown 前処理

peer direct の inbound を Agent Core に渡す前に、Conversation の
`reply_cooldown_until` / `burst_cooldown_until` を確認する。

- cooldown 中なら envelope の `availableAt` を cooldown 終了時刻にする
- Queue は未来の `availableAt` の message を handler に渡さない
- 他の due message は処理する（head-of-line blocking を解消する）
- TTL は cooldown 中も進む

cooldown の適用対象は `counterpart_subject_id` が `agent:` で始まる peer 会話だけ。
human 会話には適用しない。

### 設定

`src/config/config.ts` に環境変数を追加し、既定値を設定する。

- `PEER_CONVERSATION_MAX_TURNS=15`
- `PEER_CONVERSATION_MAX_ACTIVE=3`
- `PEER_CONVERSATION_RESUME_TTL_MS=86400000`
- `PEER_REPLY_COOLDOWN_MS=60000`
- `PEER_CONVERSATION_BURST_TURNS=5`
- `PEER_CONVERSATION_BURST_COOLDOWN_MS=1800000`

`RUNTIME_MAX_HOPS` は削除する。

## Out of scope

- idle の resume 候補 view
- `IdleConversationGate` の resume 判定
- peer への再開配送
- Debug UI の表示
- 既存 Conversation の再開データの migration（counter backfill を除く）

## Implementation notes

- Conversation の status は既存の `active | completed | abandoned` を使う。
- `paused` は作らない。`last_activity_at` と TTL で再開可否を表す。
- 24時間無活動は `abandoned`。再開できない。
- `outbound_turn_count` は Agent 自身の outbound のみ。inbound では増やさない。
- `burst_turn_count` は inbound / outbound 両方で増やす。
- burst cooldown 中も inbound は記録するが、outbound / resume は開始しない。
- burst cooldown 中は `burst_turn_count` を増やさない。
- burst cooldown 終了後、次の message から burst を再開する。
- `maxTurns` の判定は、該当 turn を commit した後に `abandoned` へ遷移させる。
- `completed` は Conversation Lifecycle Model の `complete` だけ。
- `abandon` は Lifecycle Model の `abandon` と上限 / TTL の両方で使う。
- `abandoned_reason` を残す。
- hop を削除した後も、message TTL / attempt / rate limit / Conversation の
  turn / cooldown で異常連鎖を防ぐ。
- 既存 `message.hop` を参照する migration / script / test があれば同時に削除する。
- `counterpart_subject_id` は Conversation 作成時に inbound actor の canonical subject から設定する。
  idle の新規 peer root では IdleConversationGate が選んだ peer の canonical subject を使う。
- `counterpart_kind` は追加しない。`agent:` prefix で peer を判定する。
- `reply_cooldown_until` は outbound commit 時に更新する。
- `burst_cooldown_until` / `reply_cooldown_until` は inbound queue の `availableAt` に使う。
- 旧 queue / outbox / payload の `hop` は unknown field として読み捨てる。
  MessageEnvelope の parse で旧 `hop` を拒否しない。
- Conversation は Agent ごとに独立し、A/B の terminal 状態を共有しない。

## 実装メモ（完了）

- hop / maxHops / RUNTIME_MAX_HOPS を全廃した。
- Conversation に counter / cooldown / counterpart / TTL を追加した。
- maxTurns 15、burst 5/30分、active 3、24時間 TTL、同一 peer active 1 を実装した。
- cooldown は inbound Queue の `availableAt` で Agent Core 前に遅延する。
- 設定は `PEER_*` 環境変数から注入する。
- レビュー: `docs/work/reviews/2026-12-01-issue-140.md`。

## Acceptance criteria

- [x] AC-140-1: `message.hop` / `RUNTIME_MAX_HOPS` / `maxHops` がコード・設定・test・docs から削除される。
- [x] AC-140-2: migration で turn / burst / TTL 列が追加され、既存 row の backfill は `scripts/backfill-conversation-counters.ts` で行う。
- [x] AC-140-3: outbound だけで turn が増え、inbound / outbound で burst が増える。
- [x] AC-140-4: maxTurns 到達で `abandoned` になり、理由が保存される。
- [x] AC-140-5: 5件ごとに30分 burst cooldown が設定され、30分後に継続できる。
- [x] AC-140-6: 24時間無活動で `abandoned` になり、再開対象から外れる。
- [x] AC-140-7: active 3 件 / 同一 peer active 1 件の制約が同一 transaction で守られる。
- [x] AC-140-8: peer direct の inbound が cooldown 中なら Agent Core 前に遅延され、他の due message は処理される。
- [x] AC-140-9: 設定値が環境変数で上書きできる。
- [x] AC-140-10: `tsc` / unit / integration / system / trace が通る。

## Tests

- FR-125: migration / repository で counter と TTL 列を確認する Integration test。
- FR-125: 既存 conversation_messages から counter が backfill される test。
- FR-125: 旧 hop を含む queue / outbox payload を読み捨てられる test。
- FR-125: outbound 1回で turn が増え、inbound では turn が増えない test。
- FR-125: inbound / outbound 合計5件で burst cooldown が設定される test。
- FR-125: 30分後に burst cooldown が解除され、継続できる test。
- FR-125: maxTurns 15 の境界で `abandoned` になる test。
- FR-125: 24時間経過で `abandoned` になり、resume 候補から外れる test。
- FR-125: active 3 件、同一 peer active 1 件の制約 test。
- FR-127: 通常 cooldown 60秒と burst cooldown 30分の test。
- FR-127: cooldown 中の peer inbound が Agent Core 前に defer され、他の due message が処理される test。
- FR-125: counterpart_subject_id の peer / human 判定 test。
- NFR-10: 設定の既定値と environment override の test。
- NFR-10: hop 削除後も message TTL / attempt / rate limit が維持される test。
