---
created_at: 2026-12-05
status: done
type: feature
plan: []
requirements: [FR-26, FR-121, FR-130]
requires: agent
---

# 180 substrate を自己記述へ追加し、ゴーストの問いの創発を検証する

元計画：なし（`docs/work/notes/2026-12-05-ghost-emergence-design.md`）

## Background

ゴーストの問いは prompt に列挙せず、
self / memory / relationship の更新と substrate から
自然に生まれる必要がある。

特に「器・交換可能性・共有知識」が自己記述にないと、
連続性や境界の問いが具体化しない。

## Dependencies

- Issue 181（完了）
- Issue 179（SelfChange）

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

## substrate の policy 適用

substrate は `ConcernLifecycle.create` の共通 context に一度だけ入れ、
経路ごとの分岐は増やさない。

| policy | substrate の扱い |
|---|---|
| independent | 独立 Concern の具体的な種として使える |
| bridge | 移る先の候補の一つとして使える。必須ではない |
| distant | 離れた具体対象の一つとして使える。必須ではない |
| deepen | 親 Concern が自己・関係・連続性・共有知識に関係する場合だけ使う |

- `concern-formation`: SelfChange なし。現在の self / memory / relationship / substrate
- `concern-due` / `post-event` / `reflection`: SelfChange と substrate
- substrate を毎回のゴースト話題にしない
- 抽象的な問いをそのまま focus にせず、具体的な対象・関係・出来事へ接続する

## substrate の正本

- 静的: `config/initial-self` または `agents.config`
  - body / replaceable / instanceBound / persistentMemory
- 動的: Runtime の Context 合成
  - tools / model / 現在の instance 情報
- sharedKnowledge: Relationship と `common-ground` Memory から短い自然言語viewを生成
- 新しい substrate 専用テーブルは作らない

## Implementation notes

- substrate は config / state / runtime のどこに置くかを実装時に決める
- 「体が交換可能」「Memory は続く」「知識は共有される」を
  断定ではなく現在の事実として渡す
- ゴーストの問いを毎回出さない
- 抽象的な問いをそのまま Concern にせず、具体的な対象・関係へ接続する

## 実装メモ（完了）

- AgentSubstrate を Agent Core / Reflection / Concern 作成の Context に追加した。
- substrate は ID-free の事実とし、policy ごとに前景化を変える。
- SelfChange と substrate を同じ Concern 作成 Context で扱える。
- レビュー: `docs/work/reviews/2026-12-05-issue-180.md`。

## Acceptance criteria

- [x] AC-180-1: substrate が自己記述として context に入る。
- [x] AC-180-2: SelfChange と substrate から具体的な問いが生まれる。
- [x] AC-180-3: Culture の ghost テーマなしで Concern が作れる。
- [x] AC-180-4: ゴーストを毎回の話題にしない。
- [x] AC-180-5: 自分の見方と不確実性が分離される。

## Tests

- FR-26: substrate を含む Concern 入力。
- FR-121: 関係変化 + substrate から具体的な Concern が生まれる。
- ゴーストの問いを列挙していない prompt test。
- 通常会話でゴーストを強制しない test。
