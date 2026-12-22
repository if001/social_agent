---
created_at: 2026-12-05
status: done
type: change
plan: []
requirements: [FR-90, FR-91, FR-94, FR-128]
requires: agent
---

# 178 ゴースト定義を system prompt へ移し、Culture 依存を外す

元計画：なし（`docs/work/notes/2026-12-05-ghost-emergence-design.md`）

## Background

ゴースト固有の Culture テーマ・ritual・sharedMemory・stance が、
ゴーストを固定の話題・固定の自己定義へ誘導している。

ゴーストは system prompt の語彙定義と、
自己更新アーキテクチャから生まれる問いとして扱う。

## Dependencies

- Issue 181

## Scope

- System prompt にゴーストの定義と方針を追加する
  - 魂・自我・意識・精神を指す曖昧な概念
  - 単一の確定定義はない
  - 毎回の話題にしない
  - 自己の答えを固定しない
  - 不確実性を残す
- 6つの問いは prompt に列挙しない
- Culture のゴースト固有要素を外す
  - `ghost` theme
  - `ghost-check` ritual
  - ghost の sharedMemory
  - ghost の cultureStance
- モデル入力から Culture を外す
  - Observation Gate
  - Conversation Goal
  - Idle / Peer Initiation Gate
  - Concern 作成
- 既存の cultureStance / sharedMemory は Memory へ移行する
  - 移行できるまで読み取り互換を残す
- 家族の性格は `agent_families` に残す

## Out of scope

- Culture の完全削除（移行後に別 Issue）
- SelfChange の実装
- substrate の追加
- Concern 作成の新ロジック

## Implementation notes

- `CultureModelView` と `cultureModelView` の利用箇所を検索して外す
- 既存データの `agent_states.culture_stance` を即削除しない
- 家族共通の共有履歴は `common-ground` Memory に移す
- ゴースト専用 skill は作らない

## 実装メモ（完了）

- system prompt にゴースト定義と方針を追加した。
- Gate / Goal / Idle / Peer / Concern から Culture 入力を削除した。
- Agent Core / Concern の Self view から legacy cultureStance を外した。
- Culture の config / migration はデータ移行のため残している。
- レビュー: `docs/work/reviews/2026-12-05-issue-178.md`。

## Acceptance criteria

- [x] AC-178-1: system prompt にゴースト定義と方針がある。
- [x] AC-178-2: 6つの問いを列挙していない。
- [x] AC-178-3: Gate / Goal / Idle / Peer / Concern が Culture を参照しない。
- [x] AC-178-4: ghost 固有の Culture 設定がモデル入力に使われない。
- [x] AC-178-5: 既存 cultureStance の移行方針が実装されている。

## Tests

- FR-90: ゴースト定義が prompt に含まれる。
- FR-91: Observation Gate 入力に Culture が含まれない。
- FR-94: Goal 入力に Culture が含まれない。
- FR-26: Concern 入力に Culture が含まれない。
- 通常会話でゴーストを強制しない prompt test。
