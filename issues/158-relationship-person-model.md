---
created_at: 2026-12-02
status: done
type: change
plan: []
requirements: [FR-6, FR-41]
requires: human
---

# 158 Relationship を人物像へ再設計し Reflection に集約する

元計画：なし（2026-12-02 の Relationship レビュー）

## Background

Relationship が約束・Task・期限の一覧になっている。
契約と prompt が「未解決の約束」「人物プロフィールを書かない」と指示しており、
人物像と約束の分離に失敗している。

Relationship は、Agent から見た相手の人物像と現在の関係理解とする。

## Scope

- Experience Integration の Relationship 候補・保存を削除
- Relationship 更新を Reflection relationship に集約
- `description` を400文字の人物像へ変更
- 人物像に書く・書かない制約を schema / prompt / skill に追加
- 既存 Relationship を削除
- peer Relationship は config 初期値へ戻す
- user-main の人物像を Memory から自動生成して確認
- 必要なら config seed として採用

## 書く

- 価値観・関心
- 考え方・判断の傾向
- コミュニケーションの好み
- 信頼性・境界・気をつける点
- 現在の距離感・信頼
- 未確認は「〜と理解している」と留保する

## 書かない

- 約束・依頼・未完了Task
- 日付・期限・予定
- 個別Eventの履歴
- 調査結果・作業ログ
- Task名・ファイル名・channel名・実装名
- 現在のConcern
- 一時的なMood / Desire
- Agent自身の行動計画
- 未確認の断定

## 実装メモ（完了）

- EI の Relationship 更新を削除し、Reflection relationship に集約した。
- Relationship を人物像・400文字へ変更した。
- 既存 Relationship を削除し、config 初期値と手書き seed へ戻した。
- 自動生成は調査文脈が強く不適切だったため、seed を採用した。
- レビュー: `docs/work/reviews/2026-12-02-issue-158.md`。

## Acceptance criteria

- [x] AC-158-1: EI が Relationship を更新しない。
- [x] AC-158-2: Reflection relationship の制約が人物像になっている。
- [x] AC-158-3: description 上限が400文字。
- [x] AC-158-4: 既存 Relationship を削除できる。
- [x] AC-158-5: peer は config 初期値へ戻る。
- [x] AC-158-6: user-main の人物像を Memory から生成して確認する。
- [x] AC-158-7: test / tsc / lint が通る。
