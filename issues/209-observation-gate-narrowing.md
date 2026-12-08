---
created_at: 2026-12-08
status: done
type: change
plan: []
requirements: [FR-91]
requires: agent
---

# 209 Observation Gate の入力を補完し、engage条件を狭める

## Background

Observation Gate の engage 率が8割超で広すぎた。
addressedTo / replyTo が設計・実装・モデル入力から漏れており、
進捗報告・詳細化・確認も engage されていた。

## Scope

- addressedTo / replyTo を設計と observationGatePayload に追加
- 進捗報告・詳細化・確認・別宛先の継続発話を ignore条件へ追加
- 「新しい事実」を外部事実・反証・境界変更に限定
- Metrics に engage → respond / no-external-action を追加
- tests / docs 更新

## Acceptance criteria

- [x] AC-209-1: addressedTo / replyTo がモデル入力に含まれる。
- [x] AC-209-2: 進捗報告・詳細化・確認をignore条件に含む。
- [x] AC-209-3: engage後の行動をMetricsで確認できる。
- [x] AC-209-4: 関連testが通る。
