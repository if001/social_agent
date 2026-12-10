---
created_at: 2026-12-10
status: done
type: change
plan: []
requirements: [FR-48, FR-51]
requires: agent
---

# 256 PredictionContextをDesire Selectorへ移す

## Background

G1/G2予測とG3 findings/hypothesesはpredictionContextとしてAgent Coreへ渡されていたが、
Agent Coreは最終出力装置でありDesireを再選択しないため、判断に使われていなかった。
PredictionContextをDesire Selectorの入力へ移し、Agent Coreから削除する。

## Scope

- AgentCorePromptViewからpredictionContextを削除
- Desire Selector payloadへpredictionContextを追加
- Selector promptへ予測誤差・G3 finding/hypothesisの使い方を追加
- prediction-g3 skillへAgent Coreでの扱いを追加
- Debug UIの表示をSelector側へ移す
- 関連test更新

## Acceptance criteria

- [x] AC-256-1: SelectorがpredictionContextを受け取る。
- [x] AC-256-2: Agent Core promptにpredictionContextがない。
- [x] AC-256-3: 予測をDesireの唯一の根拠にしない。
- [x] AC-256-4: 全testが通る。
