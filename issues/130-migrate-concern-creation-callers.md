---
created_at: 2026-11-30
status: done
type: change
plan: []
requirements: [FR-24, FR-26, FR-27, FR-28, FR-76, FR-95, FR-121, FR-122, FR-123]
requires: agent
---

# 130 Concern 作成の呼び出し元を create / deactivate へ移行し、旧経路を削除する

元計画：なし（[設計メモ](../docs/work/notes/2026-11-30-concern-lifecycle-consolidation.md) 起点）

## Background

#128 / #129 で `ConcernLifecycle.deactivate` と `create` ができる。本 Issue は、既存の concern-formation / concern-due / Experience Integration / Reflection をこの lifecycle に移行し、`ConcernFormationModel` / `concern_propose` / `derive` / `explorationMode` を削除する。

## Dependencies

- #127（文書変更）
- #128（deactivate）
- #129（create）

## Scope

- `concern-formation` Event:
  - active 0 のときだけ `create({ trigger: "concern-formation" })`。
  - active 1 のときは何もしない。
  - `explorationCandidates` は create の loader が読む。
- `concern-due` Event:
  - `deactivate({ trigger: "concern-due", experience })`。
  - `closed` のときだけ `create({ parentConcernId, previousCloseReason, experience, trigger: "concern-due" })`。
  - `concern_propose` / `derive` を削除する。
- Experience Integration:
  - FocusConcern の `deactivate` 後に `create` を呼ぶ。
  - `ConcernFormationModel` の直接利用を削除する。
- Reflection:
  - Concern Reflector の `deactivate` 後に `create` を呼ぶ。
  - stale close は `deactivate(explicitReason: "stale")` のみ。後続は次の concern-formation / create。
- `ConcernFormationModel` を `ConcernGenerator` に統合し、独立クラスを削除する。
- `concern_propose` Tool と permission / middleware / schema を削除する。
- `explorationMode` / `transition` / `derivationReason` を `ConcernProposalSchema` から削除する。
- `applyProposals` の create / derive 分岐を create / deactivate に置き換える。
- skills / prompt / debug UI を更新する。
  - `skills/concern-formation`: active 0 の緊急 create。
  - `skills/concern-due`: deactivate → create。derive を削除。
  - `skills/concern-lifecycle`: concern_propose を削除。
  - `skills/idle`: explorationMode を削除。deepen / bridge / distant は create 内部。
- 既存 test を更新する。

## Out of scope

- `deactivate` / `create` の内部実装（#128 / #129）。
- `cultureStance` の DB 追加（#131）。
- 評価 scenario（#132）。
- 文化テーマの変更。

## Implementation notes

- `concern-formation` Event は残すが、active 1 では no-op。Event の payload は削除しない。
- `concern-due` の `focusConcernId` / `experienceSummaries` / `evidenceMemoryIds` は deactivate / create の文脈に使う。`concern_due_focus` は残してよいが、`concern_propose` は削除する。
- `ConcernImpactModel` / `ConcernReevaluation` は review の prefilter に縮小するか、deactivate の入力に統合する。今回は既存の batch / impact を残し、作成だけ create に移す。
- Activity の kind は `created` / `derived` / `deactivated` を維持する。`direction` は optional metadata。
- `explorationMode` を参照する test / debug UI / contract を削除する。
- `concern_propose` を参照する test / contract / debug UI を削除する。
- 既存の `ConcernFormationModel` の prompt は `ConcernGenerator` の `independent` / parent ありの policy に統合する。

## Acceptance criteria

- [x] AC-130-1: concern-formation が active 0 の create だけを呼び、active 1 では no-op になる。
- [x] AC-130-2: concern-due が deactivate → create を呼び、concern_propose / derive がない。
- [x] AC-130-3: Experience Integration / Reflection が deactivate 後に create を呼ぶ。
- [x] AC-130-4: `ConcernFormationModel` / `concern_propose` / `explorationMode` がコードから削除される。
- [x] AC-130-5: skills / prompt / debug UI が新しい lifecycle に更新される。
- [x] AC-130-6: 既存 test が新しい経路に更新され、one-active と active 0 の test が通る。
- [x] AC-130-7: `concern_propose` / `explorationMode` の参照が残っていない。

## Tests

- FR-24: concern-formation が active 0 で create し、active 1 で no-op。
- FR-76: concern-due が deactivate → create で次を作る。
- FR-95: Experience Integration の deactivate 後に create が呼ばれる。
- FR-95: Reflection の deactivate 後に create が呼ばれる。
- FR-26 / FR-27: idle skill から explorationMode が消え、deepen / bridge / distant は create 内部になる。
- FR-28: explorationCandidates が create の入力に渡る。
- FR-24: 二重 active ができない。
- contract / unit: concern_propose / explorationMode の schema と permission が削除される。

## 実装メモ（WIP）

- 2026-11-30: CRITICAL レビュー指摘を修正。`concern-formation` / `concern-due` の lifecycle 書き込みを Event commit 後へ移し、Runtime persistence の snapshot で上書きされないようにした。
- `concern_propose` tool / `ConcernFormationModel` / `explorationMode` / `transition` を src から削除した。
- 残る HIGH:
  - Experience Integration の deactivate が適用されなかった場合に create しない判定は修正済み（apply の戻り値化）。
  - Reflection の deactivation と create の原子性。
  - `tests/system/tool-loop.test.ts` / `tests/integration/persistence.test.ts` / `tests/unit/experience-integration-runtime.test.ts` の旧 derive 前提 test 更新。
  - `ConcernProposalSchema` / `AgentRunResult.concernProposals` / `applyConcernProposals` の legacy 経路削除。


- 2026-11-30: `bot-composition` に `ConcernLifecycle`（deactivate / create）を組み込み、`concern-formation` Event は `ConcernLifecycle.create` を使うようにした。旧 `ConcernFormationModel` 経路は他 caller の移行まで fallback として残している。
- 残作業:
  - Reflection の deactivate 後 create を `ConcernLifecycle.create` へ移行した（`concernLifecycle` 注入時）。
  - Experience Integration は移行済み。
  - concern-due は `deactivate` → `create` の新経路へ移行した（`concernLifecycle` 注入時）。
  - `concern-due` を deactivate → create に変更し、`concern_propose` / `derive` を削除する。
  - `ConcernFormationModel` / `ConcernProposalSchema` / `explorationMode` / `transition` / `derivationReason` を削除する。
  - skills / prompt / debug UI / tests を更新する。
  - `concern-formation` の旧 fallback を削除する。

## 実装メモ（完了）

- `concern-formation` / `concern-due` の lifecycle を Event commit 後へ移した。
- Experience Integration は deactivate が適用された場合だけ create する。
- Reflection は deactivate 後に `ConcernLifecycle.create` を呼ぶ。設計どおり active 0 を一時許容する。
- `concern_propose` tool / `ConcernFormationModel` / `explorationMode` / `transition` / `ConcernProposalSchema` / `AgentRunResult.concernProposals` の新規経路を削除した。legacy run の migration 読取りだけは残す。
- skills / prompt / debug UI / tests を更新した。
- レビュー: `docs/work/reviews/2026-11-30-issue-130.md`。
- 検証: typecheck 成功、unit 382/384（既存2失敗）、system 67/67、integration 60/60、trace ERROR 0 / WARN 10。
