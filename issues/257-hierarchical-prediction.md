---
created_at: 2026-12-10
status: done
type: change
plan: []
requirements: [FR-48, FR-51, FR-96]
requires: agent
---

# 257 G1/G2・G3を階層的予測レイヤーとして接続する

## Background

G1/G2のinvestigationはreasonだけで、G3はfindings/hypothesesのみだった。
G3結果をDesire Selectorの再判断材料へ接続し、予測誤差・仮説評価を明示する。

## Scope

- G1/G2 investigationへuncertainty / importance / goalRelevance / targetを追加
- G3へinterpretation / predictions / previousActionを渡す
- G3Outputへsupported / refuted / unknownのevaluationsを追加
- PredictionContextへG3 evaluations / reconsiderationを追加
- Desire SelectorへG3評価とprevious-response訂正の判断を追加
- response skillへ訂正表現を追加
- G1/G2/G3/Selector prompt testを追加

## Deferred

- 元の応答メッセージへのreplyTo/thread配送
- G3結果Eventのno-external-action
- 応答前G3実行
- 古い訂正の抑制

## Acceptance criteria

- [x] AC-257-1: G1/G2がG3起動根拠を構造化して返す。
- [x] AC-257-2: G3が仮説評価を返す。
- [x] AC-257-3: SelectorがG3評価をDesireへ反映する。
- [x] AC-257-4: 全testが通る。
