---
created_at: 2026-12-06
status: done
type: change
plan: []
requirements: [FR-129, FR-130]
requires: agent
---

# 194 Concern 作成 Context に target 別 relationship を追加する

## Background

Concern 作成では relationships を取得していたが Context に含めていなかった。
全 policy で、Event の subject に対応する relationship だけを ID-free の
description として渡す。

## Scope

- `ConcernCreationContext.relationships`
- `concernPolicyModelInput` へ追加
- Event subject による絞り込み
- subject がない場合は current user
- policy prompt で関係を具体的な関心の材料にできる
- Integration / Unit test

## Acceptance criteria

- [x] AC-194-1: 全 policy の Concern Context に relationships がある。
- [x] AC-194-2: subjectId はモデルへ渡さない。
- [x] AC-194-3: 対象 Event の relationship だけが入る。
- [x] AC-194-4: 対象がない場合は current user の relationship が入る。
