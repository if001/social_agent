---
created_at: 2026-12-05
status: stop
type: feature
plan: []
requirements: [FR-26, FR-121, FR-130]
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

- Issue 181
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

FR-129 は SelfChange の目的と Memory 種別を定めているが、実装境界が不足している。

- SelfChange を既存 Reflection の `self-mood` target に含めるか、独立 target にするか
- `state_changes` を Reflection Session のどの範囲（Event / Run / target）で束縛するか
- `self-change` Memory の重複生成をどう防ぐか
- Agent Core と Concern 作成へ「直近」をどう選ぶか（Memory retrieval か明示 context か）
- SelfChange を生成する LLM と、既存 Self / Relationship Reflector の更新順序

Issue 179 の Scope だけではこれらを決められず、実装すると設計を発明することになる。
先に Reflection の target / input / commit 境界を設計する必要がある。
