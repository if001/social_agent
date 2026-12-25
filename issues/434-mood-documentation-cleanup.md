---
created_at: 2026-12-26
status: created
type: change
plan: []
requirements: [FR-9, OV-15, OV-07]
requires: human
---

# 434 D1のMood記述とTest StrategyのMood参照を現行の感情Episodeへ合わせる

## Background

Issue 367でMood、Feeling、AffectDynamicsが削除され、現在の実装は対象付きEmotionEpisodeとProcessStateを使う。D1のOV-07とOV-15にはMoodを現在の状態として扱う記述が残り、TEST_STRATEGYにもMoodを前提とする記述がある。D2の設計・詳細設計のMood記述は既存のIssue 413が扱う。このIssueはその未対応範囲だけを扱う。

D1の変更にはユーザーの承認が必要である。

## Dependencies

- Issue 413（D2の設計・詳細設計の旧Mood記述を扱う）

## Scope

- D1のOV-07、OV-15とProject Overviewに残るMoodの記述を、EmotionEpisode・ProcessStateへ置き換えるか旧設計として明示する
- TEST_STRATEGYのMoodに関する記述を実態に合わせる

## Out of scope

- D2の設計・詳細設計に残るMood記述（Issue 413）

## Acceptance criteria

- [ ] AC-434-1: D1とTEST_STRATEGYから、Moodを現行機能と誤認する記述がなくなる。
- [ ] AC-434-2: OV-07とOV-15の扱いが決まり、D1の変更がユーザーに承認されている。
- [ ] AC-434-3: trace_checkのERROR/WARNが増えない。
