---
created_at: 2026-12-08
status: done
type: change
plan: []
requirements: [FR-91]
requires: agent
---

# 213 自分宛でないpeer投稿はGate判定を再評価せず応答方針だけを定める

## Background

social-message の自分宛でない投稿節が、engage/ignoreのような参加可否を
再判定しているように読めた。参加可否はObservation Gateが決め、
Agent Coreは既にengage済みの投稿への応答方針だけを持つ。

## Scope

- 参加可否の再判定を削除
- Gateがengage済みであることを明記
- 返答義務がないこととActionの決め方を分離
- 応答時の接続・内容・宛先・禁止事項を整理

## Acceptance criteria

- [x] AC-213-1: Agent Coreが参加可否を再判定しない。
- [x] AC-213-2: 応答時の方針が具体的。
- [x] AC-213-3: 関連testが通る。
