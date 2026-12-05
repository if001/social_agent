---
created_at: 2026-12-05
status: done
type: change
plan: []
requirements: [FR-129]
requires: agent
---

# 184 SelfChange を実変更時だけ生成する

## Background

`self-change` target は `state_changes` の内容にかかわらずモデルを呼び、
返却された SelfChange を保存していた。
FR-129 の「self / relationships / concerns に実変更がある場合だけ」
「変更がない場合は SelfChange を作らない」をコードで保証する。

## Scope

- `state_changes` に self / relationships / concerns の変更がない場合、
  `self-change` target でモデルを呼ばない
- その場合は target を完了扱いにして次へ進む
- guard の unit test

## Out of scope

- Reflection の self 更新時に `state_changes` を書き込むかどうか
  - 現状 self 更新は `state_changes` を経由しないため、別 Issue で扱う

## 実装メモ（完了）

- guard を `TargetedReflection` に追加した。
- レビュー: `docs/work/reviews/2026-12-05-issue-184.md`。
- self 更新の state_changes 書き込みは別 Issue。

## Acceptance criteria

- [x] AC-184-1: `stateChanges` が空、又は対象外だけなら self-change model を呼ばない。
- [x] AC-184-2: self / relationships / concerns の変更があれば従来通りモデルを呼ぶ。
- [x] AC-184-3: guard test と既存 Reflection test が通る。
