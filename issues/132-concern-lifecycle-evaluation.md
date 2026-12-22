---
created_at: 2026-11-30
status: done
type: change
plan: []
requirements: [FR-24, FR-26, FR-27, FR-28, FR-76, FR-95, FR-121, FR-122, FR-123, FR-124]
requires: agent
---

# 132 Concern lifecycle の評価シナリオ（数学→ゴースト等）を追加する

元計画：なし（[設計メモ](../docs/work/notes/2026-11-30-concern-lifecycle-consolidation.md) 起点）

## Background

#128〜#131 で Concern lifecycle、create の policy、cultureStance が変わる。特に「数学の Concern が停滞・退屈で閉じ、distant 方針でゴーストの Concern が生まれる」流れは、複数の layer をまたぐため、評価 scenario で確認する必要がある。

## Dependencies

- #128（deactivate）
- #129（create）
- #130（呼び出し元の移行）
- #131（cultureStance）

## Scope

- 評価 scenario を追加する。
  - 数学の Concern が長く進展せず、boredom / avoid が反復する。
  - deactivate が `stagnant` / `bored` で閉じる。
  - create が `distant` を選び、culture view の ghost と Self の stance からゴーストの focus を作る。
- active 0 の emergency create を確認する。
- one-active の不変条件を確認する。
- create の2回呼び出し（policy → focus）を確認する。
- concern-due が deactivate → create で動き、concern_propose / derive がないことを確認する。
- `explorationMode` が存在しないことを確認する。
- 文化 stance が aka / shiro で異なり、同じ ghost テーマから異なる focus になることを確認する。

## Out of scope

- 実装の変更。
- 文化テーマの追加。
- 本番 DB の変更。

## Implementation notes

- unit test は stub した LLM で policy / focus を固定し、layer の接続を確認する。
- integration test は DB の one-active、Activity、active 0 を確認する。
- evaluation test は実 LLM の場合は確率的なので、focus がゴースト関連の具体対象であること、文化 stance を根拠にしていることを確認する。
- 既存の評価 harness / scenario の形式に合わせる。
- 「数学 → ゴースト」は `distant` の一例。`bridge` の場合は性質の共有を確認する。

## Acceptance criteria

- [x] AC-132-1: 停滞・退屈 → deactivate → create distant → ゴーストの scenario がある。
- [x] AC-132-2: active 0 の emergency create の test がある。
- [x] AC-132-3: one-active を破らない test がある。
- [x] AC-132-4: create の2回呼び出しと policy / focus の接続を確認する test がある。
- [x] AC-132-5: concern-due が deactivate → create で動く test がある。
- [x] AC-132-6: concern_propose / derive / explorationMode が存在しないことを確認する test がある。
- [x] AC-132-7: aka / shiro の stance の違いが focus に影響する test がある。

## Tests

- FR-95: 停滞・退屈の deactivate が close する。
- FR-24: active 0 の emergency create が1件作る。
- FR-24: one-active が守られる。
- FR-24: selectPolicy → generateWithPolicy の2回呼び出しを確認する。
- FR-76: concern-due が deactivate → create で動く。
- FR-26 / FR-27: distant / bridge の具体的な focus。
- FR-117 / FR-118: culture view と stance が focus に影響する。
- FR-95: 数学 → ゴーストの evaluation scenario。

## 実装メモ（完了）

- `tests/evaluation/concern-lifecycle-evaluation.test.ts` に math→ghost、active 0、one-active、単発 Feeling、aka/shiro の stance 差、旧 API 削除の test を追加した。
- 実際の `runEvaluation` harness に paired scenario を追加し、artifact 生成と semantic pass を確認した。
- generator / reviewer は入力を読み、`self.cultureStance`、`culture`、`policy`、signals が渡ることを assert した。
- レビュー: `docs/work/reviews/2026-11-30-issue-132.md`。
