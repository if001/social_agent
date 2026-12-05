---
created_at: 2026-12-05
status: stop
type: feature
plan: []
requirements: [FR-121, FR-123, FR-125]
requires: agent
---

# 179 SelfChange Memory による自己更新のメタ認知

元計画：なし（`docs/note/2026-12-05-ghost-emergence-design.md`）

## Background

`state_changes` は更新前後を記録しているが、
自己・関係・関心の更新理由として自己認知に使われていない。

MetaSelf という新しい自己モデルは作らず、
更新差分を SelfChange Memory として残し、
Reflection / Agent Core / Concern 作成で使う。

## Dependencies

- Issue 178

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

## Implementation notes

- `state_changes` の ID や raw diff をモデルへ渡さない
- 既存の Reflection target と競合しないよう、自己更新の一部として扱う
- `self-change` Memory は監査可能な source Event / Run を持つ
- 毎ターン生成せず、self / relationships / concerns の変化時だけ生成する

## Acceptance criteria

- [ ] AC-179-1: state_changes から SelfChange を生成できる。
- [ ] AC-179-2: `self-change` Memory が保存される。
- [ ] AC-179-3: Agent Core が直近の SelfChange を参照できる。
- [ ] AC-179-4: Concern 作成が SelfChange を参照できる。
- [ ] AC-179-5: 変更がない場合は生成されない。

## Tests

- FR-121: self / relationship 更新後に SelfChange が作られる。
- FR-123: 更新理由と不確実性が保存される。
- FR-125: 変更なしでは SelfChange が作られない。
- SelfChange に raw ID / before / after が含まれない。

## 停止理由（2026-12-05）

既存要件と直接矛盾するため、実装を開始しない。

- FR-117: 家族共通 Culture は family-level の固定入力であり、`ConcernLifecycle.create` へ直接渡す。
- FR-119: Culture テーマを Goal Composer / Observation Gate / Peer Initiation Gate / Concern 作成の入力に含める。
- FR-120: Culture テーマは開かれた問いとして扱い、Reflection は文化の種と `cultureStance` を変更しない。
- FR-124: `cultureStance` を Self に保存し、`create` は culture view と `cultureStance` を使う。
- AC-30: cultureStance の migration / preserve / create 入力利用を Integration test で確認する。

Issue 178 の「Culture 依存を外す」はこれらを廃止する変更であり、
先に要件・設計の変更承認が必要。
