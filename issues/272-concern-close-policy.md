---
created_at: 2026-12-11
status: done
type: change
plan: []
requirements: [FR-25, FR-123]
requires: agent
---

# 272 Concern close判定の入力とcloseReasonを明確化する

## Background

Concern Reviewのpromptが一枚の長文で、入力信号とcloseReasonの対応が不明確だった。

## Scope

- Concern Review promptを入力・判断手順・closeReason・keep条件へ再構成
- 全signalの意味と代理指標を明記
- 単一Feeling/件数/経過時間だけでcloseしない制約を明記
- Requirements/実装設計へclose判定表を追加
- prompt test更新

## Acceptance criteria

- [x] closeReasonごとの判断条件が明確。
- [x] 入力signalの用途が明確。
- [x] 単一信号でcloseしない。
- [x] 全testが通る。
