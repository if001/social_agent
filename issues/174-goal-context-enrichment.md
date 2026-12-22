---
created_at: 2026-12-04
status: done
type: change
plan: []
requirements: [FR-90, FR-94]
requires: agent
---

# 174 Goal Composer の context と recentInteractions を修正する

元計画：なし（`docs/work/notes/2026-12-04-concern-goal-context.md`、Issue 172）

## Background

Goal Composer の入力は投稿、Self、Mood、Relationship、
Concern focus 3件、recentInteractions 4件、Memory 3件に限られる。

新規 root では `recentInteractions` が空になることが多く、
現在の active Concern の本文・根拠・未解決点も渡っていない。

`recentInteractions` は次の条件で空になる。

- 初回 root
- 同じ subjectId の完了済み message-received Event がない
- eventSubjects 行がない
- subjectId が undefined / 不一致
- 過去 Run が未完了

`conversation_messages` や outbound 応答は直接見ていない。

## Dependencies

- Issue 172

## Scope

- `recentInteractions` を Conversation Message からも構成する
  - 同じ相手の直近 inbound / outbound
  - subjectId がない場合の Conversation 経由 fallback
  - 最大4件
- Goal 入力に追加
  - active Concern の本文
  - 根拠Memory 3〜5件
  - 未解決点
  - 必要なら直前のDesire
- prompt / skill に具体性制約を追加
  - 対象 + 行為 + 達成条件
  - 「深める」「考える」だけを禁止
  - 入力にない事実を作らない
- Goal は原則 Web を使わない
- Context Scout は追加しない

## Out of scope

- Concern 作成
- Goal の軽量 Agent 化
- Web の既定利用
- Goal 文字数上限の変更（80文字を維持）

## Implementation notes

- `ObservationGateInput.recentInteractions` の生成元を拡張する
- Goal の mode / 1文 / 80文字制約は維持する
- 具体性の repair は既存 schema / repair 経路に追加する

## 実装メモ（完了）

- activeConcern と evidence を Observation Gate 入力へ追加した。
- Conversation Message から recentInteractions を構成する fallback を追加した。
- Goal prompt に具体性制約を追加した。
- レビュー: `docs/work/reviews/2026-12-04-issue-174.md`。

## Acceptance criteria

- [x] AC-174-1: 新規 root でも Conversation Message から recentInteractions を作れる。
- [x] AC-174-2: Goal 入力に active Concern 本文と根拠Memoryが入る。
- [x] AC-174-3: Goal に具体的な対象・行為・達成条件を要求する。
- [x] AC-174-4: Goal は Web を既定利用しない。
- [x] AC-174-5: Context Scout を追加していない。

## Tests

- FR-94: message-received と conversation_messages の両方から recentInteractions を作る。
- FR-94: subjectId 不一致時の fallback。
- FR-94: Goal 入力に active Concern / 根拠Memoryが含まれる。
- FR-94: 抽象語だけの Goal を repair / reject する。
- FR-90: Goal が 1文・80文字・1目的を守る。
