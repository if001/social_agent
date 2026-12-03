---
created_at: 2026-12-03
status: done
type: docs
plan: []
requirements: [FR-94, NFR-12]
requires: human
---

# 171 Conversation Goal の message-level ownership を要件・設計・テストへ明記する

元計画：なし（2026-12-03 の Goal 表示レビュー）

## Background

FR-90 / FR-94 には Conversation Goal の生成・再利用はあったが、
「Goal が root ではなく返信を生成した Event に属する」ことが
明示されていなかった。

そのため Debug UI が Conversation の現在 Goal を全 message に結合し、
root に Goal、返信に Goal が出ない状態を許していた。

## Scope

- FR-94 に Goal の message-level ownership を追記
- ADR-26 / concept spec / AGENT_MOTIVATION_MODEL を更新
- NFR-12 の Debug UI 表示規則を更新
- TEST_STRATEGY の FR-94 に Debug UI test を追加
- 回帰 test 名を FR-94 に対応

## Acceptance criteria

- [x] AC-171-1: 要件に inbound root は Goal を持たないと明記。
- [x] AC-171-2: 設計に outbound reply の run Event Composition と明記。
- [x] AC-171-3: FR-94 の test strategy に Debug UI test を追加。
- [x] AC-171-4: test / tsc が通る。
