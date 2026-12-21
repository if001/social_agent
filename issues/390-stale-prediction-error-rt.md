---
created_at: 2026-12-21
status: done
type: fix
plan: []
requirements: [FR-9, FR-129]
requires: agent
---

# 390 非direct Eventで古いPrediction誤差をR_tへ残さない

起点: [再レビュー](../docs/work/reviews/2026-12-20-emotion-motivation-implementation-review-2.md) H7

## Background

LoaderはPrediction Contextから常に`予測と違った出来事`をR_tへ作り、directなmessage-receivedの`beforeResponse`だけが今回Eventの予測へ置き換える。idle、peer initiated、observed、prediction-g3-result、scheduled Eventでは前のdirect messageの予測誤差が残り、現在のEventに対応しない信号がAttentionと感情評価へ入る。

## Dependencies

なし。

## Scope

- 非direct EventのR_tへ古い`predictionEvaluations`を入れない。
- direct message-receivedの現在Event評価更新は維持する。
- 現在EventのPrediction評価とG3結果は別のsignal sourceとして扱う。

## Out of scope

- Predictionの生成方針。
- G3のfindings/evaluationsをR_tへ追加する変更（Issue 392）。

## Implementation notes

- direct判定をLoaderとRuntimeの両方で一貫させる。
- stale prediction errorの代わりにEvent種別を誤魔化すsignalを作らない。
- 現在Eventへ適用済みの評価を`beforeResponse`で置き換える経路を壊さない。

## Acceptance criteria

- [x] AC-1: 非direct EventのR_tに前回のpredictionEvaluationsが入らない。
- [x] AC-2: direct message-receivedでは今回Eventの予測評価が従来どおりR_tへ入る。
- [x] AC-3: idleness/peer/observed/scheduled/G3 Eventsのテストでstale signalがない。
- [x] AC-4: 設計メモのPrediction誤差の適用範囲が実装と一致する。

## Tests

- FR-9: 非direct Eventで古いPrediction誤差がR_tに入らない。
- FR-129: direct Eventのprediction更新が維持される。

## 実装メモ

- レビューで指摘された実装・テスト・資料を修正し、再レビューで残る正しさの問題がないことを確認した。
- レビュー記録: [2026-12-21-issue-390](../docs/work/reviews/2026-12-21-issue-390.md)
