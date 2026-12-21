---
created_at: 2026-12-21
status: done
type: fix
plan: []
requirements: [FR-9, FR-129]
requires: agent
---

# 397 SelfChangeの監査recordでRelationship変更を記録する

起点: [再レビュー](../docs/work/reviews/2026-12-20-emotion-motivation-implementation-review-2.md) M8

## Background

Relationship Reflectorの変更はReflectionInput.stateChangesへrelationshipsとして記録され、SelfChange targetのtriggerになるが、`self_change_records`のcheck constraintはself/concernsだけなので、Relationship変更をSelfChangeの監査recordとして残せない。SelfChange本文には反映できるが、変更対象の監査証跡が欠ける。

## Dependencies

なし。

## Scope

- `self_change_records`のtarget制約へrelationshipsを追加する。
- ReflectionのSelfChange record作成でRelationship変更を記録する。
- 既存のself/concerns recordとマイグレーション互換性を維持する。

## Out of scope

- Relationship Reflectorの判定ロジック変更。
- 過去のSelfChange recordの一括再生成。

## Implementation notes

- schema migrationを追加し、既存DBでも適用できるようにする。
- Relationship変更のsubjectIdは既存の監査record規約に合わせる。
- Reflection以外のSelfChange record経路へ影響させない。

## Acceptance criteria

- [x] AC-1: SelfChange recordがRelationship変更を保存できる。
- [x] AC-2: 既存のself/concerns recordの制約が維持される。
- [x] AC-3: ReflectionのRelationship stateChangesからrecordが作られる。
- [x] AC-4: migrationとintegration testが追加される。

## Tests

- FR-129: Relationship変更がSelfChangeの監査recordに残る。
- FR-9: SelfChange本文と監査recordの対象が一致する。

## 実装メモ

- レビューで指摘された実装・テスト・資料を修正し、再レビューで残る正しさの問題がないことを確認した。
- レビュー記録: [2026-12-21-issue-397](../docs/work/reviews/2026-12-21-issue-397.md)
