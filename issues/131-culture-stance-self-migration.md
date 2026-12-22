---
created_at: 2026-11-30
status: done
type: change
plan: []
requirements: [FR-117, FR-118, FR-119, FR-120, FR-124]
requires: agent
---

# 131 cultureStance を Self に追加し、aka / shiro を migration する

元計画：なし（[設計メモ](../docs/work/notes/2026-11-30-concern-lifecycle-consolidation.md) 起点）

## Background

文化は family-level の直接入力とし、個体の stance は Self に保存する方針になった。現状の `agent_states` に `culture_stance` 列はなく、aka / shiro は稼働中である。LLM で生成した migration 提案が `scripts/data/culture-stance-migration.json` にある。

## Dependencies

- #127（文書変更。cultureStance と migration の要件追加）
- #129（create が culture view を読む）
- #130（呼び出し元の移行）

## Scope

- `CultureStanceSchema` を追加する。
  - `{ themeId, stance }` の配列、最大4件、themeId は文化テーマに存在する。
- `PersistedSelfSchema` に `cultureStance` を追加する。
- `agent_states.culture_stance`（jsonb, default `[]`）を追加する migration を作る。
- Context Loader が `culture_stance` を読み、`CurrentSelf` に含める。
- 既存 agent（aka / shiro）を `scripts/data/culture-stance-migration.json` から backfill する。
  - 空のときだけ書き、非空は上書きしない。
  - `ao` は文化 stance を持たないため対象外。
- 新規 agent は `initializeAgent` / `initialSelfFromConfig` で config の `stances` から seed する。
- Reflection は `culture_stance` を preserve する。初期は model-facing `SelfSchema` に含めない。
- `create` が `Self.cultureStance` を読み、culture view と一緒に生成入力へ渡す。
- unit / integration test を追加する。

## Out of scope

- 文化テーマ / 儀式の変更。
- 既存の `self-related` Memory seed の削除。重複が問題になったら別 Issue。
- Reflection から stance を更新する機能（Phase 2）。
- `cultureStance` の再生成 UI。

## Implementation notes

- migration データの形は `scripts/data/culture-stance-migration.json` を正とする。
- `cultureStance` の `stance` は一人称の短い文。最大500文字。
- DB 列は `jsonb`。`PersistedSelfSchema` の default は `[]`。
- `SelfSchema`（model-facing writer）には初期実装で追加しない。Reflection の update 対象外にして preserve する。
- `agent_states` の update で `culture_stance` を触らないようにする。
- `ao` は config に stance がないため seed / migration しない。
- migration は idempotent。既存の非空 stance を上書きしない。
- `initializeAgent` は config の `stances[agentId]` を `cultureStance` に変換する。
- 生成データは LLM 生成の提案であり、実装時に内容をレビューする。

## Acceptance criteria

- [x] AC-131-1: `agent_states.culture_stance` が追加され、既存 DB に migration できる。
- [x] AC-131-2: `PersistedSelfSchema` / Context Loader / `CurrentSelf` が `cultureStance` を扱う。
- [x] AC-131-3: aka / shiro が migration データから backfill され、空のときだけ書かれる。
- [x] AC-131-4: 新規 agent が config から stance を seed する。ao は対象外。
- [x] AC-131-5: Reflection が `culture_stance` を preserve する。
- [x] AC-131-6: `create` が culture view と `cultureStance` を生成入力に含める。
- [x] AC-131-7: migration を再実行しても重複・上書きがない。

## Tests

- FR-117: schema に適合する stance だけを保存する。
- FR-118: migration が aka / shiro を backfill し、再実行しても変わらない。
- FR-118: 非空の stance を上書きしない。
- FR-118: ao には stance を作らない。
- FR-119: create の入力に culture view と stance が含まれる。
- FR-120: Reflection が stance を preserve する。
- integration: `agent_states.culture_stance` の読み書きと version 競合。

## 実装メモ（完了）

- `SelfCultureStanceSchema` / `SelfCultureStancesSchema` を追加し、`PersistedSelfSchema.cultureStance`（optional）に保存。model-facing `SelfSchema` には追加せず、Reflection の更新対象外にした。
- `agent_states.culture_stance` を追加する migration 0069 を適用した。
- Context Loader / concern create の Self 読み込みに cultureStance を含めた。
- `initializeAgent` は insert 時だけ config から seed し、`overwriteConfiguredSelf` では上書きしない。`resetRuntime` は reset 時に seed する。
- `scripts/migrate-culture-stance.ts` で既存 aka/shiro を backfill。live DB に 3 stances ずつ適用し、再実行で 0 件更新を確認。
- レビュー: `docs/work/reviews/2026-11-30-issue-131.md`。
