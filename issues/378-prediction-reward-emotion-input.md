---
created_at: 2026-12-20
status: done
type: change
plan: []
requirements: [FR-9, FR-62, FR-87]
requires: agent
---

# 378 Prediction誤差とR_tを感情評価へ渡し、二重加算を防ぐ

起点: [実装レビュー](../docs/work/reviews/2026-12-20-emotion-motivation-implementation-review.md)

## Background

設計の支援ループはPredictionから次のDesireとappraisalへ戻り、`R_t`はPrediction、ProcessState、Experience Integration、Concern Review、Tool結果から作り、`F_E`へ渡す。現在predictionContextはDesire Selectorだけに渡り、R_tは進展・Run失敗の2条件だけで、感情評価へ届かない。さらにAgent CoreとProcessStateの同じ感情評価をruntimeで重複排除していない。

## Dependencies

- [376](376-emotion-concern-post-event-input.md)

## Scope

- Prediction誤差を、感情評価の補助入力またはID-free appraisal contextとしてAgent Coreへ渡す経路を決めて実装する。
- `R_t`を既存のPrediction、ProcessState、Experience Integration、Concern Review、Tool結果から作る一時的なviewとして拡張する。
- `R_t`をAttentionCandidateとEmotionRuntimeの両方へ渡す。
- 同じ感情・対象・原因がAgent CoreとProcessStateの両方から返った場合、Runtimeで一度だけ反映する。
- Prompt、test、設計メモを更新する。Issue 256のpredictionContextの扱いと設計メモの支援ループを整合させる。

## Out of scope

- 新しい報酬tableや報酬モジュールの追加。
- 未来の接近・Event時間の変更。
- 感情からConcernへの入力。

## Implementation notes

- `R_t`は保存しない一時的なviewとし、既存のsignalから作る。
- Prediction誤差は、現在のObservation、Self、Memoryと照らした補助信号であり、感情を強制しない。
- Agent CoreのpromptへpredictionContextを戻す場合は、Issue 256の契約を更新し、ID-freeのcompact viewだけを渡す。
- 二重加算の検査は、targetId/targetKind/targetLabel/causeLabel/emotionをキーにする。Runtimeが統合し、promptの遵守だけに依存しない。
- Tool結果の成功・失敗はTool単位で扱い、Run全体のfailure_reasonだけに限定しない。

## Acceptance criteria

- [x] AC-1: Prediction誤差がDesireと感情評価のどちらへ使われるかを設計と実装で一致させる。
- [x] AC-2: R_tが既存signalから作られ、M_tとF_Eへ渡る。
- [x] AC-3: 同じ感情評価がAgent CoreとProcessStateから重複しても強度が二重加算されない。
- [x] AC-4: 新しい報酬モジュール、報酬table、保存状態を作らない。
- [x] AC-5: prompt、test、設計メモが更新される。

## Tests

- FR-9: Prediction誤差がappraisal contextへ届く。
- FR-9: 同じtarget/causeのappraisalをruntimeが二重加算しない。
- FR-62: PredictionContextの扱いが契約と設計メモで一致する。

## 実装メモ

- `RewardSignalSchema`と`AgentCoreInput.rewardSignals`を追加し、R_tを一時viewとして扱った。
- `buildRewardSignals`は進展、Run失敗、Tool失敗、ProcessState、Prediction誤差からR_tを作る。
- Prediction誤差は`predictionContext`全体ではなくR_tに含め、Agent Coreの感情評価とAttentionCandidateへ渡す。
- directなmessage-receivedでは、`beforeResponse`後に現在Eventの評価でR_tとAttentionCandidateを更新する。
- Runtime-onlyの`attentionCandidatePool`を保持し、top 3の更新が現在候補と一致するようにした。poolはAgentCoreInputから削除する。
- `applyEmotionEvent`でAgent Core評価と同じProcessState評価を重複加算しない。
- 設計メモとtestを更新した。
- レビュー記録: [2026-12-20-issue-378](../docs/work/reviews/2026-12-20-issue-378.md)
