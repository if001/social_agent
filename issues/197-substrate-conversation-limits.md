---
created_at: 2026-12-07
status: done
type: change
plan: []
requirements: [FR-130]
requires: agent
---

# 197 substrate の会話能力を具体的な制約値で表す

## Background

substrate の会話能力が「複数ターン=可」「peer開始=allowlist」など抽象的で、
Agent Core の Context に peer 一覧がないため peer 起点の表現も適切でない。
環境変数の具体的な会話制約を渡す。

## Scope

- `capabilities.conversation` を数値・時間へ変更
  - maxTurns
  - maxActive
  - resumeTtlMs
  - replyCooldownMs
  - burstTurns
  - burstCooldownMs
- 「途中の会話に返答できる」と自然言語で表示
- peer 開始・再開の capability を削除
- config から値を合成
- test / docs 更新

## 実装メモ（完了）

- 会話能力を環境変数の数値で表示するようにした。
- peer 一覧は Agent Core Context にないため、peer 起点の表現を削除した。
- レビュー: `docs/work/reviews/2026-12-05-issue-197.md`。

## Acceptance criteria

- [x] AC-197-1: 最大ターン数が substrate に入る。
- [x] AC-197-2: burst 回数と cooldown が入る。
- [x] AC-197-3: 返信間隔・再開 TTL が入る。
- [x] AC-197-4: peer 起点の能力表示がない。
