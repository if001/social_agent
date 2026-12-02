---
created_at: 2026-12-02
status: done
type: change
plan: []
requirements: [FR-6]
requires: human
---

# 159 aka の user-main Relationship を追加する

元計画：なし（2026-12-02 の Relationship 追加）

## Background

#158 で Relationship を人物像へ再設計したが、user-main は shiro にだけ設定していた。
aka の user に関する Memory から、aka 視点の人物像 seed を追加する。

## Scope

- `config/initial-self/aka.yaml` に `subjectId: user-main` を追加
- Relationship を config 初期値へ再適用
- 400文字以内、人物像のみ

## 実装メモ（完了）

- aka の config に user-main の人物像を追加した。
- DB へ適用し、再 dry-run 0件を確認した。
- レビュー: `docs/work/reviews/2026-12-02-issue-159.md`。

## Acceptance criteria

- [x] AC-159-1: aka の config に user-main の人物像がある。
- [x] AC-159-2: DB の aka relationships に user-main が入る。
- [x] AC-159-3: 再 dry-run が冪等。
