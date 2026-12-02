---
created_at: 2026-12-02
status: done
type: change
plan: []
requirements: [FR-6, FR-41]
requires: human
---

# 156 self_story を config 初期値へリセットし更新制約を追加する

元計画：なし（2026-12-02 の self_story レビュー）

## Background

`selfStory` は `config/initial-self/*.yaml` の `selfNarrative` と
`selfContinuity` を連結した値を初期値とし、`initializeAgent` が
`agent_states.self_story` へ insert している。

しかし運用後の値が調査結果・Task 名・channel 名などの作業ログになり、
現在の自己理解ではなくなっている。

- aka: 台帳・補正・照合などの調査手続き
- shiro: channel・下稿・台帳判定などの作業内容
- ao: 初期 seed のまま

## Scope

- `self_story` だけを config 初期値へ戻す script を追加
- identity / disposition / commitments / concerns / memories / relationships は変更しない
- script は dry-run 既定、`--apply` で更新、冪等
- Reflection の `self_story` 制約を skill / prompt / schema description に追加
- ContextBuilder の `selfStory` 上限を契約と同じ600文字に揃える

## self_story の制約

書く:

- 現在の自己理解
- 継続する役割
- 経験から生じた現在の変化
- 次の経験へつなげる構え

書かない:

- 出来事の時系列
- 調査結果・作業ログ
- Task 名、ファイル名、channel 名、実装名
- 日付、ID
- 現在の Concern
- 一時的な Mood / Desire
- commitments の重複
- disposition の単なる言い換え

2〜4文、現在形、600文字以内。

## Dependencies

- なし

## 実装メモ（完了）

- config 初期値から self_story だけを戻す script を追加した。
- 本番 DB に適用し、再 dry-run 0件を確認した。
- Reflection の skill / prompt / schema に制約を追加した。
- ContextBuilder の上限を600文字へ統一した。
- レビュー: `docs/work/reviews/2026-12-02-issue-156.md`。

## Acceptance criteria

- [x] AC-156-1: config 初期値から self_story を復元する script がある。
- [x] AC-156-2: script は self_story だけを変更する。
- [x] AC-156-3: script は dry-run / apply / 再実行で冪等。
- [x] AC-156-4: Reflection skill / prompt / schema に書く・書かない制約がある。
- [x] AC-156-5: ContextBuilder の selfStory 上限が600になる。
- [x] AC-156-6: test / tsc / lint が通る。

## Tests

- FR-6: config 初期値と DB self_story の一致。
- FR-6: 他 field を変更しない。
- FR-41: Reflection の selfStory 制約。
- FR-6: ContextBuilder の600文字上限。
