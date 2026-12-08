---
created_at: 2026-12-08
status: done
type: change
plan: []
requirements: [FR-3, FR-12, FR-43]
requires: agent
---

# 201 Agent Core を最小Context + Tool取得へ整理する

## Background

自己・関係・変化・能力を初期Promptへ詰めず、
必要なものをToolで取得する。
L0（Event / active Concern / Goal / 最小自己 / 制約 / Tool）、
L1〜L3（selfStory / commitments / Mood / SelfChange / substrate /
Relationship / Memory / previousDesire）を分ける。

## Scope

- Agent Core prompt から recentView の previousDesire / recentExperiences を外す
- `substrate_get` Tool を追加
- `previous_desire_get` Tool を追加
- Agent Core system prompt / idle / social-message skill を更新
- test 更新

## 実装メモ（完了）

- 最小ContextとTool取得の分担を実装した。
- レビュー: `docs/work/reviews/2026-12-05-issue-201.md`。

## Acceptance criteria

- [x] AC-201-1: 初期ContextはEvent / active Concern / Goal / 最小自己 / 制約 / Tool。
- [x] AC-201-2: selfStory / commitments / Mood / SelfChange / substrate / Relationship / Memory はTool経由。
- [x] AC-201-3: previousDesire は初期Promptにない。
- [x] AC-201-4: idle / social-message skill にTool利用条件がある。
