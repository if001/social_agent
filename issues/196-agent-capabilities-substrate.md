---
created_at: 2026-12-07
status: done
type: change
plan: []
requirements: [FR-130]
requires: agent
---

# 196 substrate に Agent-level capabilities を追加する

## Background

substrate は Tool 能力だけでなく、Agent として実行できることを持つ。
idle の実行間隔、Scheduled Task の制約、非同期・複数ターン会話、
peer 会話、能動的なチャンネル発話を、環境変数・config から合成する。

## Scope

- `AgentSubstrate.capabilities` を追加
- config から idle 間隔、Scheduled Task、会話、出力能力を合成
- LLM には自然言語で能力を渡す
- Agent Core / Reflection / Concern の substrate に反映
- Unit / Integration test

## Out of scope

- reflection / concern-due / concern-formation を能力として追加
- Event ごとの Action 許可・禁止

## 実装メモ（完了）

- substrate.capabilities を追加した。
- レビュー: `docs/work/reviews/2026-12-05-issue-196.md`。

## Acceptance criteria

- [x] AC-196-1: substrate に Agent-level capabilities がある。
- [x] AC-196-2: idle 間隔が config から反映される。
- [x] AC-196-3: Scheduled Task の「明示依頼のみ」制約が反映される。
- [x] AC-196-4: 非同期会話・peer 開始・能動発話が環境に応じて反映される。
- [x] AC-196-5: 既存 test が通る。
