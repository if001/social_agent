---
created_at: 2026-12-08
status: done
type: change
plan: []
requirements: [FR-9, FR-85]
requires: agent
---

# 207 負のFeeling appraisal を観測可能な条件へ変更する

## Background

負のFeelingがほぼ出ない原因として、抽象的な感情条件と、
Agentの行動範囲・取り消し可能性の情報不足を確認した。
user / peer / web / 自分の行動で同じ基準を使い、
Agentが観測できる出来事へ条件を具体化する。

## Scope

- system prompt に共通の Feeling appraisal を追加
- social-message / user-message に同じ基準を追加
- idle / concern-due の抽象語を具体化
- substrate_get に Action の取り消し可能性を追加
- test 更新

## Acceptance criteria

- [x] AC-207-1: 訂正・不一致と境界侵害を区別する。
- [x] AC-207-2: 自分自身の行動への感情を含む。
- [x] AC-207-3: Web検索内容への感情を含む。
- [x] AC-207-4: 送信・ファイル・Scheduled Task・Memoryの取消可能性を渡す。
- [x] AC-207-5: 関連 test が通る。
