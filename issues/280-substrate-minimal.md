---
created_at: 2026-12-11
status: done
type: change
plan: []
requirements: [FR-130]
requires: agent
---

# 280 substrateをbody/continuityへ最小化する

## Background

substrateにmodel/memory/knowledge/tools replacementが残っていたが、
view・判断で使われていなかった。物理境界はbody.formから導出できる。

## Scope

- body.replacement、model、memory、knowledge、tools.replacementを削除
- body.formとcontinuityだけのStatic Profileへ変更
- continuity.knowledgeを追加し、知識境界を自然言語化
- 全Initial Self YAMLを更新
- testを更新

## Acceptance criteria

- [x] 未使用の構造fieldが削除される。
- [x] bodyから物理境界を導出する。
- [x] 知識境界が自然な文章になる。
- [x] 全testが通る。
