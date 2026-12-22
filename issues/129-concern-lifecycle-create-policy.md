---
created_at: 2026-11-30
status: done
type: change
plan: []
requirements: [FR-24, FR-95, FR-121, FR-122]
requires: agent
---

# 129 ConcernLifecycle.create の二段階 policy と generator を実装する

元計画：なし（[設計メモ](../docs/work/notes/2026-11-30-concern-lifecycle-consolidation.md) 起点）

## Background

Concern の作成が ConcernFormationModel と concern_propose(derive) に分かれ、deepen / bridge / distant は使われていない。設計メモでは、`ConcernLifecycle.create` が active 0 前提で、`selectPolicy`（LLM）→ `generateWithPolicy`（LLM）の2回で policy と focus を決める。create は親を閉じない。

本 Issue は create の application service、context loader、2つの LLM port を実装する。deactivate は #128、呼び出し元の移行は #130。

## Dependencies

- #127（文書変更。FR-121 / FR-122 の追加）
- #128（ConcernLifecycle と Context Loader の土台）

## Scope

- `CreateConcernInput` を定義する。
  - `agentId` / `parentConcernId?` / `previousCloseReason?` / `trigger` / `observation?` / `experience?` / `currentDesire?` / `now`
  - `memories` / `self` / `mood` / `culture` / `explorationCandidates` は引数にしない。
- `CreationPolicy` を定義する。
  - `independent` / `deepen` / `bridge` / `distant`
- `ConcernContextLoader` を拡張する。
  - parent / self / mood / recentExperiences / currentDesire
  - 検索 query を組み立て、memories を取得
  - culture view / explorationCandidates を取得
- `selectPolicy`（LLM）を実装する。
  - 入力: parent / previousCloseReason / experience / memories / culture / exploration / desire
  - 出力: `{ policy, reason }`
- `generateWithPolicy`（LLM）を実装する。
  - policy ごとの prompt
  - 出力: `{ focus, motiveKinds, reason, evidenceMemoryIds? }`
- `create` を実装する。
  - 親は inactive 前提。create は親を閉じない。
  - active の判定はしない。one-active は repository / DB 制約で守る。
  - 新しい active Concern と Activity（created / derived、fromConcernId、direction、previousCloseReason）を同じ transaction で保存する。
- policy と focus が食い違ってもエラーにしない。policy は内部専用で、Activity に監査用に残す。
- unit / integration test を追加する。

## Out of scope

- `deactivate` の実装（#128）。
- 呼び出し元の移行（#130）。
- `cultureStance` の Self 追加（#131）。create は culture view と既存 Self を読む。
- 文化テーマの変更。

## Implementation notes

- 2回の LLM 呼び出しは `selectPolicy` → `generateWithPolicy` の順。1回にまとめない。
- `selectPolicy` は決定論的に決めない。決定論は emergency のみ。
- `deepen`: 親の下位問い・検証方法・具体例。
- `bridge`: 親から性質を一つ抽象化し、共有する別領域の具体対象。
- `distant`: 親から離れた具体対象。culture / exploration を使う。
- `independent`: 親なし。Self / Mood / Desire / Memory / culture / exploration。
- `previousCloseReason` が `stagnant` / `bored` なら `distant` を優先する。
- `create` は active 0 前提。active がある場合は DB の one-active 制約で失敗させる。
- 文化は direct input。`cultureStance` は #131 で追加されるまで Self に存在しなくてよい。
- 失敗時は active 0 のまま。呼び出し側が emergency / 再試行を決める。

## Acceptance criteria

- [x] AC-129-1: `selectPolicy` が policy と reason を返す。
- [x] AC-129-2: `generateWithPolicy` が policy に応じた focus / motiveKinds を返す。
- [x] AC-129-3: `independent` / `deepen` / `bridge` / `distant` の4 policy を扱える。
- [x] AC-129-4: `create` が active 0 前提で active Concern を1件作る。
- [x] AC-129-5: create が親を閉じない。親は inactive のまま。
- [x] AC-129-6: policy と focus が食い違ってもエラーにならない。
- [x] AC-129-7: culture view と explorationCandidates が生成入力に含まれる。
- [x] AC-129-8: 失敗時に active 0 のままになり、DB の one-active 制約を壊さない。

## Tests

- FR-24: create が active Concern を1件作り、Activity に fromConcernId / direction を残す。
- FR-95: `previousCloseReason=stagnant` で `distant` が選ばれる。
- FR-95: parent がある場合に `deepen` / `bridge` / `distant` の focus が具体化される。
- FR-95: parent がない場合に `independent` が選ばれる。
- FR-95: policy と focus が食い違っても成功する。
- FR-24: active が存在する場合に DB 制約で失敗する。
- FR-95: culture / exploration が入力に含まれる。
- unit: stub した2つの LLM port で呼び出し順と入力を検証する。

## 実装メモ

- `src/application/concern-create.ts` に `ConcernLifecycleCreate`、`ConcernPolicySelector`、`ConcernGenerator`、`ConcernCreationRepository` を追加した。`ConcernLifecycle.create` から委譲できる。
- `src/infrastructure/agent/concern-create-model.ts` に policy selector と policy 別 generator prompt を追加した。
- `src/infrastructure/persistence/postgres-concern-creation.ts` で Self / Mood / 最近の経験 / Memory / culture / exploration を読み、active Concern と Activity（created / derived、sourceConcernId、direction、previous_close_reason）を同一 transaction で保存する。
- `concern_activities.direction`（0067）と `previous_close_reason`（0068）を追加した。
- テスト: unit 9件、integration 3件。`experience` / `observation` の伝播、Memory query、policy 別 prompt、lineage、culture/exploration 入力を確認した。
- レビュー: `docs/work/reviews/2026-11-30-issue-129.md`。
- 全 unit の既存失敗2件は `experience-integration` の "JSON object" 期待で、#129 の変更外。
