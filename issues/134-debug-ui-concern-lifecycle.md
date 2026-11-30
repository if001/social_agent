---
id: 134
title: debug UI を Concern lifecycle / cultureStance に追随させる
status: done
type: change
dependencies: [130, 131, 133]
---

# 134 debug UI を Concern lifecycle / cultureStance に追随させる

## 背景

#130〜#133 で Concern lifecycle と cultureStance が変わったが、debug UI は
旧 `concernProposals` / `派生` 前提の表示と、新しい Activity metadata を返していない。

## スコープ

- debug API が `cultureStance`、Activity の `direction` / `previousCloseReason` / `reason` を返す。
- concern-due の結果を keep / close / create で表示する。
- `newConcernProposals` の残存表示を削除する。
- Self / 入力スナップショットに `cultureStance` を表示する。
- test を新しい表示に更新する。

## 実装メモ（完了）

- debug API に `cultureStance`、Activity の `reason` / `direction` / `previousCloseReason` を追加した。
- concern-due の結果を keep / close のみ / close → create / create で表示する。
- 旧 `newConcernProposals` 表示を削除した。
- live DB の shiro で API 返却を確認した。
- レビュー: `docs/work/reviews/2026-11-30-issue-134.md`。

## Acceptance criteria

- [x] AC-134-1: Activity に direction / previousCloseReason / reason が表示される。
- [x] AC-134-2: concern-due が keep / close のみ / close → create を区別する。
- [x] AC-134-3: Self / 入力 snapshot に cultureStance が表示される。
- [x] AC-134-4: 旧 concernProposals 表示が残らない。
- [x] AC-134-5: debug UI test が通る。
