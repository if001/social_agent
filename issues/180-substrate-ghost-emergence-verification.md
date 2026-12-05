---
created_at: 2026-12-05
status: stop
type: feature
plan: []
requirements: [FR-26, FR-121]
requires: agent
---

# 180 substrate を自己記述へ追加し、ゴーストの問いの創発を検証する

元計画：なし（`docs/note/2026-12-05-ghost-emergence-design.md`）

## Background

ゴーストの問いは prompt に列挙せず、
self / memory / relationship の更新と substrate から
自然に生まれる必要がある。

特に「器・交換可能性・共有知識」が自己記述にないと、
連続性や境界の問いが具体化しない。

## Dependencies

- Issue 178
- Issue 179

## Scope

- `AgentSubstrate` を定義する
  - body
  - replaceable
  - instanceBound
  - persistentMemory
  - sharedKnowledge
  - tools
- substrate を Agent Core / Reflection / Concern 作成の context に追加する
- substrate は ID を含めず、自然言語の自己記述として渡す
- SelfChange と substrate から具体的な緊張を作る
- Culture の ghost テーマなしで Concern が作られることを確認する

## Out of scope

- substrate の自動更新
- 新しい自己モデル
- 完全な長期的問いリスト
- 本番データの変更

## Implementation notes

- substrate は config / state / runtime のどこに置くかを実装時に決める
- 「体が交換可能」「Memory は続く」「知識は共有される」を
  断定ではなく現在の事実として渡す
- ゴーストの問いを毎回出さない
- 抽象的な問いをそのまま Concern にせず、具体的な対象・関係へ接続する

## Acceptance criteria

- [ ] AC-180-1: substrate が自己記述として context に入る。
- [ ] AC-180-2: SelfChange と substrate から具体的な問いが生まれる。
- [ ] AC-180-3: Culture の ghost テーマなしで Concern が作れる。
- [ ] AC-180-4: ゴーストを毎回の話題にしない。
- [ ] AC-180-5: 自分の見方と不確実性が分離される。

## Tests

- FR-26: substrate を含む Concern 入力。
- FR-121: 関係変化 + substrate から具体的な Concern が生まれる。
- ゴーストの問いを列挙していない prompt test。
- 通常会話でゴーストを強制しない test。

## 停止理由（2026-12-05）

既存要件と直接矛盾するため、実装を開始しない。

- FR-117: 家族共通 Culture は family-level の固定入力であり、`ConcernLifecycle.create` へ直接渡す。
- FR-119: Culture テーマを Goal Composer / Observation Gate / Peer Initiation Gate / Concern 作成の入力に含める。
- FR-120: Culture テーマは開かれた問いとして扱い、Reflection は文化の種と `cultureStance` を変更しない。
- FR-124: `cultureStance` を Self に保存し、`create` は culture view と `cultureStance` を使う。
- AC-30: cultureStance の migration / preserve / create 入力利用を Integration test で確認する。

Issue 178 の「Culture 依存を外す」はこれらを廃止する変更であり、
先に要件・設計の変更承認が必要。
