---
created_at: 2026-12-05
status: done
type: feature
plan: []
requirements: [FR-121, FR-123, FR-125, FR-129]
requires: agent
---

# 179 SelfChange Memory による自己更新のメタ認知

元計画：なし（`docs/work/notes/2026-12-05-ghost-emergence-design.md`）

## Background

`state_changes` は更新前後を記録しているが、
自己・関係・関心の更新理由として自己認知に使われていない。

MetaSelf という新しい自己モデルは作らず、
更新差分を SelfChange Memory として残し、
Reflection / Agent Core / Concern 作成で使う。

## Dependencies

- Issue 181

## Scope

- `state_changes` から semantic な自己変化を抽出する
- Reflection に SelfChange の入力を追加する
- `self-change` Memory を生成する
  - changed
  - preserved
  - reason
  - relatedConcern
  - uncertainty
- 詳細な before / after は `state_changes` に残し、
  model には短い SelfChange だけを渡す
- 最近の SelfChange を Agent Core の context に追加する
- Concern 作成に SelfChange を渡す
- 変更がない場合は SelfChange を作らない

## Out of scope

- MetaSelf の独立モデル・テーブル
- substrate の追加
- 長期的な問いの列挙
- Culture の完全削除

## 設計決定（2026-12-05 承認）

- Reflection に新しい `self-change` target を追加し、既存 target の最後に実行する。
- `state_changes` は Reflection Session の Event に対応する Run / target に束縛する。
- self-change target は、Session の state_changes と self / relationship / concern の前後状態を使う。
- `self-change` Memory は Reflection Session ごとに1件を上限とし、change fingerprint で冪等化する。
- Agent Core と Concern 作成には、直近の `self-change` を明示的な context として渡す。
- Memory は履歴・検索用に残す。
- raw before / after / ID はモデルへ渡さない。

## Implementation notes

- `state_changes` の ID や raw diff をモデルへ渡さない
- 既存の Reflection target と競合しないよう、自己更新の一部として扱う
- `self-change` Memory は監査可能な source Event / Run を持つ
- 毎ターン生成せず、self / relationships / concerns の変化時だけ生成する

## 実装メモ（完了）

- `self-change` Reflection target を追加し、モデルが changed / preserved / reason / uncertainty を生成する。
- Session の state_changes を semantic input として追加した。
- self-change Memory を `MemoryWriteService` で保存する。
- Agent Core / Concern 作成に直近の self-change を渡す。
- レビュー: `docs/work/reviews/2026-12-05-issue-179.md`。

## Acceptance criteria

- [x] AC-179-1: state_changes から SelfChange を生成できる。
- [x] AC-179-2: `self-change` Memory が保存される。
- [x] AC-179-3: Agent Core が直近の SelfChange を参照できる。
- [x] AC-179-4: Concern 作成が SelfChange を参照できる。
- [x] AC-179-5: 変更がない場合は生成されない。

## Tests

- FR-121: self / relationship 更新後に SelfChange が作られる。
- FR-123: 更新理由と不確実性が保存される。
- FR-125: 変更なしでは SelfChange が作られない。
- SelfChange に raw ID / before / after が含まれない。
