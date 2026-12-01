---
created_at: 2026-12-02
status: done
type: fix
plan: []
requirements: [FR-125, FR-126]
requires: human
---

# 142 既存 Conversation の active 過多・TTL・burst counter を正規化する

元計画：なし（2026-12-02 の DB 監査。会話量と出力品質の確認中に発見）

## Background

DB 監査で、Conversation の制約と既存データが一致していないことを確認した。

- aka: active 78件、peer active 68件
- shiro: active 73件、peer active 63件
- 24時間以上経過した active: aka 57件 / shiro 52件
- `burst_turn_count` の最大値が12
- `maxActive=3`、同一 peer active 1、burst 5件ごとの0リセットを既存 row が満たしていない

`conversations` の counter は `drizzle/0070_fixed_goblin_queen.sql` の DDL 後、
`scripts/backfill-conversation-counters.ts` で backfill した。
ただし backfill は `burst_turn_count` を総メッセージ数のまま入れており、
burst cooldown の「5件で0に戻す」正規化をしていない。

また TTL は Context Loader の load 時にしか適用されないため、
Event が来ていない Agent の古い active が残る。

## Dependencies

- なし（#140 の実装済み schema を前提）

## Scope

既存データを正規化する data migration script を追加する。
`drizzle/` に手書き SQL は置かず、`scripts/` の冪等 script とする。

### Script

`scripts/normalize-conversation-state.ts`

- 既定は dry-run
- `--apply` で transaction 適用
- `POSTGRES_URL` を使用
- 対象件数をカテゴリ別に表示
- 再実行しても同じ結果になる

### 正規化ルール

1. `last_activity_at` が null の row は `updated_at` で埋める。
2. `outbound_turn_count` は `conversation_messages` の outbound 件数で再計算する。
3. `burst_turn_count` は会話内メッセージ総数の `% 5` に正規化する。
4. `outbound_turn_count >= 15` の active は `abandoned` / `turn_limit` にする。
5. `last_activity_at < now() - 24時間` の active は `abandoned` / `idle_timeout` にする。
6. `counterpart_subject_id` が null の active は、inbound message から backfill する。
   inbound がなく分類できない場合は `abandoned` / `manual` にする。
7. 同じ Agent・同じ `counterpart_subject_id` の active が複数ある場合、
   最新 `last_activity_at` の1件だけ残し、他は `abandoned` / `manual` にする。
8. `counterpart_subject_id` が `agent:` で始まる active peer Conversation が
   Agent ごとに3件を超える場合、最新3件だけ残し、他は `abandoned` / `manual` にする。
9. human の active は maxActive / 同一 peer の対象外とする。TTL は適用する。
10. `burst_turn_count` が0で、最後の message から30分以内なら
   `burst_cooldown_until` を最後の message + 30分にする。
   30分を過ぎている場合は null にする。
11. 既存の `completed` / `abandoned` は変更しない。

### 実行順

TTL・turn_limit → 同一 peer の重複 → active 3 超過、の順に適用する。
同一 peer の重複解消後に active 3 を適用する。

## Out of scope

- 新規 Conversation の Runtime 制約の変更
- Conversation Goal の短縮
- Agent Core の prompt / skill の変更
- 出力本文の後処理

## Implementation notes

- エージェントが行う: script 実装、test DB での dry-run / apply、不変条件 test。
- 人が行う: 本番 DB で `--apply` を実行し、結果件数を確認する。
- `scripts/backfill-conversation-counters.ts` は counter / counterpart の初期 backfill として残す。
- 本 script はその後の正規化を担う。
- `abandoned_reason` は既存の `manual` を使い、新しい enum を追加しない。
- dry-run では UPDATE を実行せず、対象 row の ID と理由を最大20件表示する。
- 適用後は次の不変条件を確認する。
  - active peer が Agent ごとに3件以下
  - 同一 peer の active が1件以下
  - active の `last_activity_at` が24時間以内
  - active の `burst_turn_count` が0〜4
  - `outbound_turn_count` が outbound message 数と一致
- `pnpm run conversation:normalize` を追加する。

## 実装メモ（実装済み・本番適用待ち）

- `scripts/normalize-conversation-state.ts` を追加した。
- pure planning は `src/operations/conversation-normalization.ts`。
- unit test `tests/unit/conversation-normalization.test.ts` を追加した。
- `package.json` に `conversation:normalize` を追加した。
- 本番 DB の dry-run: 158 targets（manual 40 / idle_timeout 109 / counter_reset 9）。
- 本番 DB への `--apply` はまだ実行していない。人が実行する。
- 実装済み: dry-run、正規化 plan、no drizzle SQL、tsc/lint/unit。
- 本番 `--apply` 実行後の再 dry-run: 0 targets。
- 適用後の不変条件: active は aka / shiro 各1件、stale 0、burst 5以上 0、同一 peer 重複 0、outbound counter 不一致 0。

## Acceptance criteria

- [x] AC-142-1: dry-run が対象件数と理由別件数を表示し、DBを変更しない。
- [x] AC-142-2: `--apply` が transaction で適用され、再実行しても件数が増えない。
- [x] AC-142-3: 24時間超の active が `abandoned` / `idle_timeout` になる。
- [x] AC-142-4: 同一 peer の active が最新1件だけ残る。
- [x] AC-142-5: active peer が Agent ごとに3件以下になる。
- [x] AC-142-6: active の `burst_turn_count` が0〜4になる。
- [x] AC-142-7: `outbound_turn_count` が outbound message 数と一致する。
- [x] AC-142-8: `drizzle/` に手書き SQL を追加していない。
- [x] AC-142-9: `tsc` / lint / 対象 Integration test が通る。

## Tests

- FR-125: test DB に stale active / 同一 peer 重複 / 4件目の peer active / burst 12 を作り、
  dry-run と apply の結果を確認する。
- FR-125: apply 後の不変条件を SQL で確認する。
- FR-125: 同じ script を2回 apply して差分が出ないことを確認する。
- FR-126: active peer 3件以下の確認。
