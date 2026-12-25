---
created_at: 2026-12-26
status: created
type: change
plan: []
requirements: [FR-9, OV-15]
requires: agent
---

# 434 Moodを前提とする旧記述を現行の感情Episodeへ合わせる

## Background

Issue 367でMood、Feeling、AffectDynamicsが削除され、現在の実装は対象付きEmotionEpisodeとProcessStateを使う。一方、D1のOV-15とProject Overview、D2の設計・詳細設計・Test StrategyにはMoodを現在の状態として扱う記述が残っている。D1の変更を伴うため、Issue 433から切り出した。

## Scope

- D1 / D2に残るMoodの旧記述を確認し、EmotionEpisode・ProcessStateへ置き換えるか旧設計として明示する
- OV-15など、Moodを前提とするIDの扱いを決める
- Test StrategyのMoodに関する記述を実態に合わせる

## Acceptance criteria

- [ ] AC-434-1: 読者がMoodを現行機能と誤認する記述がなくなる。
- [ ] AC-434-2: 要件・設計に残すなら実装とテストがあり、残さないなら廃止または旧設計として明示される。
- [ ] AC-434-3: trace_checkのERROR/WARNが増えない。
