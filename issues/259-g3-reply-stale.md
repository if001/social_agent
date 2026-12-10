---
created_at: 2026-12-10
status: done
type: change
plan: []
requirements: [FR-52]
requires: agent
---

# 259 G3結果のreplyContextと古い訂正抑制を接続する

## Background

G3結果の追加発話・no-external-actionは選べるようになったが、
元の会話スレッドへの配送情報と、古いG3結果の抑制がなかった。

## Scope

- G3Inputへsource EventのreplyContextとsourceOccurredAtを追加
- prediction-g3-result Eventへ引き継ぐ
- PredictionContext.reconsiderationへsourceOccurredAt/staleを追加
- 5分超のreconsiderationをstaleとしてSelectorで抑制
- prompt testを追加

## Acceptance criteria

- [x] AC-259-1: G3結果がreplyContextを引き継ぐ。
- [x] AC-259-2: 古いreconsiderationをstaleとして扱う。
- [x] AC-259-3: 全testが通る。
