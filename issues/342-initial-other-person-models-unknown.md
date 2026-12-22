---
created_at: 2026-12-16
status: done
type: change
plan: []
requirements: [OV-01, OV-02]
requires: agent
---

# 342 初期の相手person_modelを未知として扱う

## Background

config/initial-selfのaka / shiroは、相手とユーザーをまだ知らない初期状態に変更された。まだよく知らないaspectをinferredのままにするとpersonModelCoverageで既知として重み付けされるため、confidenceもuncertainに揃える。既存の相手を遊び相手・ライバルとして知っている前提のtestも初期状態に合わせる。

## Scope

- aka / shiroの初期person_modelのother aspectを「まだよく知らない」、confidence `uncertain`にする。
- 初期状態のtestを、相手とユーザーをまだ知らないことの確認へ変更する。

## Out of scope

- 初期状態のself person_model・他agentの設定変更。
- person modelの抽出・更新方式の変更。

## Acceptance criteria

- [x] AC-1: config/initial-selfのother person_modelが未知として初期化される。
- [x] AC-2: 既存のplaymate/rival前提のtestが新しい初期状態に合う。
- [x] AC-3: testが通る。

## Tests

- OV-01 / OV-02: config initial-self unit test。


## 実装メモ

- aka / shiroのother person_model（peer / user-main）のsummaryを「まだよく知らない」にし、confidenceを`uncertain`に変更。
- `tachikoma-persona.test.ts`のplaymate / rival前提のtestを、peer / userをまだ知らない初期状態の確認へ変更。
- unit全件を再実行し、既知の失敗を含めて解消した。
