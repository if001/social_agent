---
created_at: 2026-12-06
status: done
type: change
plan: []
requirements: [FR-129, FR-130]
requires: agent
---

# 193 ゴースト設計の MEDIUM 指摘を解消する

## Background

分析レポート 2026-12-06 の MEDIUM 3件を解消する。
- state_changes と self_change_records の監査場所の文書ずれ
- ARCHITECTURE / AGENT_EVENT_AND_EXPERIENCE_OVERVIEW の未反映
- SelfChange 検索 API の利用経路がない

## Scope

- 設計メモ・要件の監査場所を実装に合わせる
- architecture / overview に self_changes / self_change_records と target を追記
- SelfChange 検索 Tool を追加
- self-change Memory を新規・検索対象から外す（legacy は保持）
- test / docs 更新

## 実装メモ（完了）

- 監査場所の文書、architecture / overview、検索 Tool を更新した。
- legacy self-change Memory は新規・検索・Reconciliation から除外した。
- レビュー: `docs/work/reviews/2026-12-05-issue-193.md`。

## Acceptance criteria

- [x] AC-193-1: 監査場所の文書が実装と一致する。
- [x] AC-193-2: architecture / overview に協調が記載される。
- [x] AC-193-3: SelfChange 検索 Tool が使える。
- [x] AC-193-4: 新規 self-change Memory を作らない。
