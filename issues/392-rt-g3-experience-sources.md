---
created_at: 2026-12-21
status: done
type: fix
plan: []
requirements: [FR-9, FR-129]
requires: agent
---

# 392 R_tのG3結果とExperience統合の入力を設計と一致させる

起点: [再レビュー](../docs/work/reviews/2026-12-20-emotion-motivation-implementation-review-2.md) M1, M2

## Background

`buildRewardSignals`は`predictionEvaluations`だけを使い、G3のfindings/evaluationsはR_tへ入っていない。G3 Eventのobservation contentもH2のprojectionで落ちるため、prediction-g3-result skillの入力が失われる余地がある。またR_tの設計一覧はExperience IntegrationとConcern Reviewを挙げるが、実装の独立signalはConcern Activityだけに寄っている。

## Dependencies

Issue 390。

## Scope

- G3のfindings/hypotheses/evaluationsをID-freeのR_t signalとして扱う。
- G3結果の概要をprediction-g3-result skillが利用できる形で保持する。
- Experience Integrationの寄与をR_tのsignalとして持つか、設計上の入力元を現実装へ合わせて明確化する。
- Concern Reviewの既存signalと設計メモの一覧を一致させる。

## Out of scope

- G3の調査アルゴリズム変更。
- 新しい報酬tableや永続reward module。

## Implementation notes

- G3の詳細をAgent Core promptへ全文投入せず、既存の一時R_t viewへ入れる。
- R_tは保存状態にしない。
- 設計メモの上流一覧と後段実装一覧を同じ表現にする。

## Acceptance criteria

- [x] AC-1: G3 findings/hypotheses/evaluationsからR_t signalが作られる。
- [x] AC-2: G3 Eventのskill入力が壊れない。
- [x] AC-3: Experience IntegrationとConcern ReviewのR_t入力元が設計と実装で一致する。
- [x] AC-4: stale prediction errorとG3 signalが混同されない。
- [x] AC-5: unit testと設計メモが更新される。

## Tests

- FR-9: G3結果がR_tへ入り、非direct Eventのstale prediction errorと分離される。
- FR-129: G3 skill入力とR_t viewが同じ確定結果を参照する。

## 実装メモ

- レビューで指摘された実装・テスト・資料を修正し、再レビューで残る正しさの問題がないことを確認した。
- レビュー記録: [2026-12-21-issue-392](../docs/work/reviews/2026-12-21-issue-392.md)
