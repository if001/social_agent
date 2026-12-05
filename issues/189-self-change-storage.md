---
created_at: 2026-12-06
status: done
type: change
plan: []
requirements: [FR-129]
requires: agent
---

# 189 SelfChange を self_changes / self_change_records に保存する

## Background

SelfChange は現在 `memories(kind = self-change)` に文章として保存している。
メタ認知の入力・監査・検索を明確にするため、意味の正本と変更明細を分ける。

## Scope

- `self_changes` を追加
  - changed / preserved / reason / uncertainty
  - reflection_id unique
  - embedding
- `self_change_records` を追加
  - target = self / relationships / concerns
  - self は field を持つ
  - before / after / evidence
- Reflection の self-change commit を新テーブルへ変更
- Agent Core / Concern の「最新 SelfChange」を新テーブルから取得
- 新規の self-change Memory 保存を削除
- changed / preserved / reason / uncertainty の短文化

## Out of scope

- Reflection の self 更新から before / after を導出する完全な経路
  - Issue 187
- SelfChange の embedding 検索 API
  - テーブルには embedding 列を用意する

## 実装メモ（完了）

- `self_changes` / `self_change_records` を追加した。
- Memory への新規 self-change 保存をやめた。
- self 更新明細と embedding 検索は Issue 187 / 後続 Issue。
- レビュー: `docs/work/reviews/2026-12-05-issue-189.md`。

## Acceptance criteria

- [x] AC-189-1: self-change target が self_changes と self_change_records を保存する。
- [x] AC-189-2: Agent Core と Concern が self_changes の最新を参照する。
- [x] AC-189-3: 新規の self-change Memory を作らない。
- [x] AC-189-4: changed 等が短い文章に制限される。
