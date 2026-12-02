---
created_at: 2026-12-02
status: done
type: change
plan: []
requirements: [FR-6]
requires: human
---

# 157 selfStory の明示的な config 初期値を設定する

元計画：なし（2026-12-02 の self_story レビュー）

## Background

`self_story` の初期値は `config/initial-self/*.yaml` の
`selfNarrative` と `selfContinuity` を連結して作っていた。

#156 のリセットは既存の連結値へ戻しただけで、
新しい selfStory 制約に沿った初期値を config に明示していない。

## Scope

- `InitialSelfConfig.agent.selfStory` を任意項目として追加
- `initialSelfFromConfig` は `selfStory` があればそれを優先
- 各 Agent の YAML に明示的な `selfStory` を追加
- リセット script で新しい初期値へ再適用
- 既存の `selfNarrative` / `selfContinuity` は後方互換の fallback として残す

## Seed 方針

- 2〜4文、現在形、600文字以内
- 現在の自己理解・継続する役割・次の経験への構え
- 作業ログ、Task名、ファイル名、channel名、日付、ID、
  現在のConcern、一時的なMood / Desire、commitmentsの重複を含めない

## 実装メモ（完了）

- config に明示的な `selfStory` を追加した。
- 3 Agent の seed を設定し、DB へ再適用した。
- 未指定時は従来の `selfNarrative + selfContinuity` へ fallback する。
- レビュー: `docs/work/reviews/2026-12-02-issue-157.md`。

## Acceptance criteria

- [x] AC-157-1: `selfStory` を config から読める。
- [x] AC-157-2: `selfStory` がある場合は連結値より優先される。
- [x] AC-157-3: 3 Agent の YAML に seed がある。
- [x] AC-157-4: DB の self_story が新しい seed と一致する。
- [x] AC-157-5: test / tsc / lint が通る。
