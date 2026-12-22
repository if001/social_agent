---
created_at: 2026-12-19
status: done
type: docs
plan: []
requirements: [FR-3, FR-9, FR-87, FR-90]
requires: agent
---

# 368 感情モデルの要件・設計ドキュメント更新

起点: [感情の概念整理](../docs/work/notes/2026-12-19-emotion-concept.md)

## Background

実装変更に合わせて、要件・設計文書からMood / Feelingを前提にした記述をなくし、対象付き感情、残響、時間遷移、行動の閉ループを反映する。

## Dependencies

- [366](366-emotion-episode-core.md)
- [367](367-emotion-action-integration.md)

## Scope

- `docs/D2/REQUIREMENTS.md`のFeeling / Mood / ProcessState / NFR / ACを更新する。
- `docs/D2/ARCHITECTURE.md`のデータフロー、ADR、State説明を更新する。
- `docs/D2/AGENT_MOTIVATION_MODEL.md`と`docs/D2/AGENT_EVENT_AND_EXPERIENCE_OVERVIEW.md`を更新する。
- 旧感情処理を削除したことをArtifactとテストへ反映する。

## Out of scope

- 一次ドキュメント`spec/`の大幅な書き換え。
- 新規ADRの大規模な分割。

## Implementation notes

- `spec/`の古いMood / Feeling記述は設計経緯として残し、現行仕様との差を冒頭注記する。
- fr IDは既存のFR-9を現行仕様へ更新し、新規の要件IDを増やさない。

## Acceptance criteria

- [x] AC-1: 現行文書にMood / Feelingを現行状態として説明する記述がない。
- [x] AC-2: EmotionEpisode、発生源、対象、残響、解消、閉ループが要件と設計に反映される。
- [x] AC-3: 旧Mood / Feelingの保存と更新を要件から削除する。

## Tests

- 文書検査。
