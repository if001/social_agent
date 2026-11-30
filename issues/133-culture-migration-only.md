---
id: 133
title: culture の起動時 insert を廃止しデータマイグレーションへ移す
status: done
type: change
dependencies: [131]
---

# 133 culture の起動時 insert を廃止しデータマイグレーションへ移す

## 背景

`initializeAgent` / `resetRuntime` が culture Memory seeds と `cultureStance` を直接 insert していた。
方針変更により、起動時の culture 関連 insert は行わず、データマイグレーションで冪等に追加する。

LLM の構造化出力 schema は LangChain の tool call を使う方針を維持する。repair prompt 内の
`outputSchema` は現状維持とする。

## スコープ

- `initializeAgent` / `resetRuntime` から `seedCultureMemories` と `cultureStance` seed を外す。
- データマイグレーションで culture Memory seeds と `cultureStance` を追加する。
- migration は空の stance だけを更新し、Memory は安定 ID で missing のみ insert する。
- FR-118 / FR-124 を「データマイグレーションで追加」に更新する。

## Acceptance criteria

- [x] AC-133-1: 起動時に culture Memory / cultureStance を insert しない。
- [x] AC-133-2: migration が aka / shiro の culture Memory seeds と stance を追加する。
- [x] AC-133-3: migration を再実行しても重複・上書きがない。
- [x] AC-133-4: 新規 agent は migration 実行まで culture を持たず、実行後に持つ。
- [x] AC-133-5: FR-118 / FR-124 と test が新しい挙動に一致する。

## 実装メモ（完了）

- 起動時の `seedCultureMemories` / `cultureStance` seed を削除した。
- `scripts/migrate-culture-stance.ts` が culture Memory seeds と stance を冪等に追加する。
- `cultureMigrationPlan` で payload と config の agent を列挙し、payload の reviewed stance を優先する。
- live DB に migration を適用し、aka/shiro の 5 culture Memories と 3 stances を確認した。
- レビュー: `docs/work/reviews/2026-11-30-issue-133.md`。

## Verification

- `tsc --noEmit`
- culture unit / integration
- migration dry-run / apply / re-apply
- trace_check
