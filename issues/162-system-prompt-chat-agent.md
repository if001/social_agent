---
created_at: 2026-12-03
status: done
type: change
plan: []
requirements: [FR-85, FR-90]
requires: human
---

# 162 system prompt を最小化しユーザー返答を chat agent 向けに整える

元計画：なし（2026-12-03 の prompt レビュー）

## Background

- core prompt が長く、同じ規則が複数 skill に重複している
- `idle`、`G3`、`predictionContext` など Agent が知らないプロジェクト語が説明なしで使われている
- `user-message` skill が存在するが、message-received の route は social-message だけ
- ユーザー返答の判断基準が social-message と core に分散している

## Scope

- message-received の route に user-message を追加
- user-message を人間 direct 専用の chat 応答 skill へ改訂
- social-message を peer direct / observed 専用へ整理
- core prompt を共通規則だけに短縮
- idle / concern-due / concern-formation / G3 などに短い定義を追加
- 重複する長さ・質問・内部情報の規則を整理
- test を新しい構造へ更新

## 判断

- 既定長は 2〜3文。明示的な説明要求時だけ長くする
- human direct は user-message、peer は social-message
- skill は分ける。human と peer で返信義務・Goal・観測経路が異なるため

## 実装メモ（完了）

- human direct は user-message、peer は social-message に分けた。
- core prompt を共通規則中心に短縮し、主要語を定義した。
- レビュー: `docs/work/reviews/2026-12-03-issue-162.md`。

## Acceptance criteria

- [x] AC-162-1: message-received で user-message と social-message が案内される。
- [x] AC-162-2: user-message に chat 応答の判断基準・禁止事項・不明時の扱いがある。
- [x] AC-162-3: core prompt から未説明のプロジェクト語が減る。
- [x] AC-162-4: idle など主要語に短い定義がある。
- [x] AC-162-5: 重複する規則が整理される。
- [x] AC-162-6: test / tsc / lint が通る。

## Tests

- FR-85, FR-90: route と human/peer の skill 分離
- FR-85: user-message の応答規則
- NFR-12: prompt の用語説明
