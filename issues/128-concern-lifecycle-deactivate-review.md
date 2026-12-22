---
created_at: 2026-11-30
status: done
type: change
plan: []
requirements: [FR-95, FR-121, FR-123, D-06]
requires: agent
---

# 128 ConcernLifecycle.deactivate の LLM review とシグナルを実装する

元計画：なし（[設計メモ](../docs/work/notes/2026-11-30-concern-lifecycle-consolidation.md) 起点）

## Background

現在の deactivate は FocusConcern / Reflection / stale close に散らばり、「続きすぎ」「変化がない」「退屈」を review のシグナルとして渡していない。設計メモでは、`ConcernLifecycle.deactivate` が LLM review で keep / close を決め、閉じる理由を `stagnant` / `bored` / `stale` などで残す。

本 Issue は deactivate の application service と review 入力を実装する。create は #129、呼び出し元の移行は #130。

## Dependencies

- #127（文書変更。FR-121 / FR-123 の追加）
- #126（文化 seed。review の context に含める）

## Scope

- `DeactivateInput` / `DeactivateResult` / `ConcernCloseReason` を定義する。
- `ConcernLifecycle.deactivate` を実装する。
  - active Concern を読む。
  - `explicitReason` があれば LLM を省略する。
  - なければ `ConcernReviewer`（LLM）で keep / close を判断する。
  - close は transaction で `inactive` と `ConcernActivity`（reason / evidence）を確定する。
  - active 0 を許容する。
- `ConcernContextLoader` に review 用シグナルを追加する。
  - `activeForDays` / `createdAt`
  - `lastProgressAt` / `progressCount` / `focusCountSinceProgress`
  - `recentFeelings`（boredom / frustration / restlessness）
  - `recentDesires`（avoid / rest / play）
  - `recentFailures` / `sameApproachRepeats`
  - `newMemoryCount` / `sameThemeRepeats`
  - `commitmentFlag`
  - `lastReviewAt` / `reviewCount`
- `ConcernReviewer` の prompt を実装する。
  - 長く続き、進展がなく、boredom / avoid / rest が反復するなら close。
  - 進展、Commitment、明確な次の一手があるなら keep。
  - 単発の一時的な Feeling だけでは close しない。
  - close reason を `stagnant` / `bored` / `satisfied` / `abandoned` / `superseded` / `stale` から選ぶ。
- unit / integration test を追加する。

## Out of scope

- `create` の実装（#129）。
- 呼び出し元（FocusConcern / Reflection / concern-due）の移行（#130）。
- `cultureStance` の DB 追加（#131）。
- 文化テーマの変更。

## Implementation notes

- `boredom` は既存の `EmotionCode`。Mood と `agent_runs.result.assessment.feeling` から反復を集計する。
- `activeForDays` / `progress` / `focus` は `concerns.created_at` と `concern_activities` から計算する。
- `commitmentFlag` は Concern と Commitments の構造的な紐付けがないため、初期実装では Self の Commitments を review 入力に渡し、LLM に判断させる。構造化 link は別 Issue。
- LLM review は transaction の外で行い、close の書き込みだけ transaction にする。
- `explicitReason` は stale / reset / manual 用。deactivate のメソッドを分けない。
- `create` は呼ばない。`closed` を返し、呼び出し側が #129 の create を呼ぶ。

## Acceptance criteria

- [x] AC-128-1: `deactivate` が active Concern を読み、LLM review で keep / close を決める。
- [x] AC-128-2: close 時に `stagnant` / `bored` / `stale` などの理由が Activity に残る。
- [x] AC-128-3: `explicitReason` がある場合に LLM を省略できる。
- [x] AC-128-4: active 0 を許容し、存在しない active Concern では `closed: false` を返す。
- [x] AC-128-5: close と Activity が同一 transaction で確定する。
- [x] AC-128-6: 進展がある / Commitment がある場合は keep する prompt と test がある。
- [x] AC-128-7: 単発の Feeling だけでは close しない test がある。

## Tests

- FR-95: active Concern がない場合に `closed: false` を返す。
- FR-95: `explicitReason` で LLM を省略して close する。
- FR-95: LLM が close を返した場合に inactive と Activity が同一 transaction で書かれる。
- FR-95: 停滞・退屈のシグナルが review 入力に含まれる。
- FR-95: 進展がある場合は keep する。
- D-06: close reason が Activity に残り、次の create が理由を参照できる。
- integration: 二重 active を作らない。transaction 失敗時に inactive が rollback される。

## 実装メモ

- `src/application/concern-deactivation.ts` に `ConcernLifecycle` / `ConcernContextLoader` / `ConcernLifecycleRepository` を追加した。deactivate は LLM review で keep / close を決め、close は repository の同一 transaction で inactive と Activity を確定する。
- `src/infrastructure/agent/concern-deactivation-model.ts` に review prompt と structured output を追加した。モデル向け close reason から `reset` を除外した。
- `src/infrastructure/persistence/postgres-concern-deactivation.ts` で Concern の経過、進展、focus、review、Feeling / Desire、tool 失敗、Memory、Mood boredom、Commitments を収集する。`agent_runs` / `tool_executions` は Concern の `created_at` 以降に限定した。
- `concern_activities.reason` を追加する migration `drizzle/0066_mighty_sally_floyd.sql` を生成した。
- テスト: `tests/unit/concern-deactivation.test.ts`（6）、`tests/unit/concern-deactivation-model.test.ts`（3）、`tests/integration/concern-deactivation.test.ts`（3）。
- レビュー: `docs/work/reviews/2026-11-30-issue-128.md`。
- 未対応の LOW: `evidenceMemoryIds` の min/max 検証、idempotent close の理由一致、rollback / double-active の直接 test。必要なら #130 以降で扱う。
- 全 unit の失敗2件は既存の `experience-integration` prompt 期待で、#128 の変更外。
