---
created_at: 2026-12-20
status: done
type: bug
plan: []
requirements: [FR-9, FR-43]
requires: agent
---

# 387 R_tの進展signalを実運用の確定結果から作る

起点: [再レビュー](../docs/work/reviews/2026-12-20-emotion-motivation-implementation-review-2.md) H4

## Background

LoaderはR_tの進展signalを`state_changes`の`target='concerns'`行から作るが、`PostgresRuntimePersistence.commit`は常に`changes: []`を渡す。`state_changes`へ書くのは`event-transaction.ts`のその配列だけなので、productionでは`進展した経験`が発生しない。Experience Integrationの結果、Concern Reviewの満足・未解消も直接はR_tへ入っていない。

## Scope

- 進展signalを、実際に確定したConcern/Experienceの結果から生成する。
- Concern Reviewの満足・未解消、Experience Integrationの結果を、既存の一時viewとしてR_tへ反映する。
- 新しい報酬tableや保存型を作らない。
- 進展がない場合に誤ってsignalを出さない。
- testと設計メモを更新する。

## Out of scope

- 新しいstate_changesの永続化設計。
- 報酬スコアの学習・最適化。
- Concernの自動更新規則の変更。

## Implementation notes

- 既存のconcern activities、experience integrationの結果、state changes、またはRuntimeが既に持つ結果からsignalを作る。
- どのEvent/Runの結果をR_tへ使うかを明示し、古い結果を再利用しない。
- R_tは保存しない一時viewとし、AttentionCandidateとAgent Coreの両方へ届ける。
- 進展signalは成功・満足・実質的な前進を示す事実に限定する。

## Acceptance criteria

- [x] AC-1: 本番の確定結果から進展signalが生成される。
- [x] AC-2: Concern Reviewの満足・未解消がR_tへ反映される。
- [x] AC-3: 古い結果や単なるEvent発生を進展として扱わない。
- [x] AC-4: 新しい保存tableや報酬モジュールを追加しない。
- [x] AC-5: testと設計メモが更新される。

## Tests

- FR-9: 実際のConcern/Experienceの進展で`進展した経験`が生成される。
- FR-43: R_tがAttentionCandidateとAgent Coreの入力へ届く。

## 実装メモ

- 確定済みConcern Activityの`derived`と、`deactivated` reason `satisfied`から進展signalを作る。
- `reviewed` direction `keep`から未解消signalを作る。
- 最新の完了Eventだけを参照し、古い進展を再利用しない。
- レビュー記録: [2026-12-20-issue-387](../docs/work/reviews/2026-12-20-issue-387.md)
