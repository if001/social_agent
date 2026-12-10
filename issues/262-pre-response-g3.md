---
created_at: 2026-12-10
status: done
type: change
plan: []
requirements: [FR-48, FR-51]
requires: agent
---

# 262 応答前G1/G2とG3を接続する

## Background

G1/G2とG3は応答後だけだった。
予測誤差・不確実性が高く、応答前に深い解釈が必要な場合、
Desire Selectorの前にG3結果を渡す必要がある。

## Scope

- PredictionService.beforeResponseを追加
- 応答前にG1/G2を実行し、結果をSelector用predictionContextへ入れる
- investigation時はG3Service.investigateを同期実行
- afterResponseはbeforeResponseの結果を再利用し、二重LLM callを避ける
- AgentRuntimeからbeforeResponseを呼ぶ
- system testを追加

## Acceptance criteria

- [x] AC-262-1: 応答前G1/G2が実行できる。
- [x] AC-262-2: 応答前G3結果がSelectorへ渡る。
- [x] AC-262-3: afterResponseが同じ予測を再利用する。
- [x] AC-262-4: 全testが通る。
