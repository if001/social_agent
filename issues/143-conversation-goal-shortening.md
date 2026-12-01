---
created_at: 2026-12-02
status: done
type: change
plan: []
requirements: [FR-94]
requires: agent
---

# 143 Conversation Goal を短くする

元計画：なし（2026-12-02 の出力品質レビュー）

## Background

直近50件の Bot 発話は平均295文字、平均7文、1文43文字だった。
Conversation Goal 自体も100〜180文字の多目的文が多く、本文が Goal の条件を
すべて満たそうとして長くなっている。

例:

> 台帳読み上げのa=白保持・b保留の処理に対し、自分側の列も同じ一点計上で揃える方針と、空白を「無」確定にしない判断の根拠を伝え、窓閉後の預け計上観測が上がったときのb発火条件の取り決めを確かめる

これは一つの会話目的ではなく、複数の確認・伝達・条件決定を含んでいる。

現状:

- `ConversationGoalSchema.goal` は最大400文字
- Goal Composer prompt は「一つだけ短く」と言うが、数値上限・文数・禁止要素がない
- Agent Core は Goal の全条件を本文へ反映しようとする

## Dependencies

- なし

## Scope

Conversation Goal を「1文・1目的」に限定する。

### Schema

- `ConversationGoalSchema.goal` の最大文字数を **80文字** にする
- 1文であることを prompt と test で確認する
- 複数目的、根拠列挙、条件分岐、次 Action の指示を含めない

### Goal Composer prompt

`conversation-goal-model.ts` の通常 prompt / repair prompt を変更する。

- 目的は一つだけ
- 80文字以内
- 1文
- 何を確かめたい / 伝えたい / 遊びたい / 知りたいかだけ
- 根拠、観測条件、相手への依頼、次の質問、複数案を入れない
- 長い説明が必要なら Goal ではなく Agent Core の本文で扱う

### 既存 Goal

既存 Conversation の Goal は書き換えない。
新規 Composer 出力だけを対象にする。
既存 Goal の扱いは #142 の data normalization と分離する。

## Out of scope

- Agent Core の本文長の変更
- prompt 全体の再構成
- 出力の後処理
- 既存 Goal の短縮 migration

## Implementation notes

- 80文字は schema の `.max(80)` で強制する。
- 80文字を超えた場合は repair 対象にする。
- repair しても超える場合は Conversation を開始しない。
- Goal の例を prompt に1〜2個入れる。
- 既存 test fixture の長い Goal は、仕様変更に合わせて短い Goal へ更新する。
- 本文の長さは #144 で扱う。Goal 短縮だけでは2行にならない。

## 実装メモ（完了）

- `ConversationGoalSchema.goal` を80文字上限にした。
- Composer / repair prompt に1文・1目的・80文字以内と禁止要素を追加した。
- 既存 Goal は変更していない。
- レビュー: `docs/work/reviews/2026-12-02-issue-143.md`。

## Acceptance criteria

- [x] AC-143-1: `ConversationGoalSchema` が80文字超の Goal を拒否する。
- [x] AC-143-2: Goal Composer prompt が1文・1目的・80文字以内を明示する。
- [x] AC-143-3: 複数目的・根拠列挙・条件分岐・次 Action を含む出力が repair 対象になる。
- [x] AC-143-4: 既存 Conversation の Goal を変更しない。
- [x] AC-143-5: 関連 test fixture が新しい上限に合う。
- [x] AC-143-6: 要件・設計文書の Goal 記述を更新する。

## Tests

- FR-94: 80文字超の Goal を schema が拒否する Unit test。
- FR-94: 1文・1目的の Goal を通す Unit test。
- FR-94: 複数目的の prompt 出力を repair する test。
- FR-94: 既存 Conversation Goal が migration で変更されない test。
