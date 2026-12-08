---
created_at: 2026-12-08
status: done
type: change
plan: []
requirements: [NFR-12]
requires: agent
---

# 205 Debug UI に SQL 指標ページを追加する

## Background

Agent がコンセプトに沿って動いているかを観測するため、
Concern、Mood、Conversation、Self、Memory、Relationship、自律性の
SQL集計を Debug UI で確認できるようにする。

## Scope

- `GET /api/agents/:agentId/metrics`
- `/agents/:id/metrics` ページ
- Concern / Mood / Conversation / Self / Memory / Relationship / 自律性の集計
- 期間 7 / 30 / 90 日
- 読み取り専用 SQL のみ
- Tool失敗率・品質安全指標は対象外

## Acceptance criteria

- [x] AC-205-1: Agent ごとの SQL 指標 API がある。
- [x] AC-205-2: Metrics ページとナビゲーションがある。
- [x] AC-205-3: 期間を切り替えられる。
- [x] AC-205-4: Debug UI の読み取り専用境界を維持する。
