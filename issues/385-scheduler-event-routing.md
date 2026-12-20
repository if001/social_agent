---
created_at: 2026-12-20
status: created
type: bug
plan: []
requirements: [FR-9, FR-43, FR-47]
requires: agent
---

# 385 Scheduler EventのtargetKindをAgent Coreのskill routingへ届ける

起点: [再レビュー](../docs/work/reviews/2026-12-20-emotion-motivation-implementation-review-2.md) H2

## Background

Schedulerは内部Eventに`targetKind`を入れるが`sourceType`を入れない。`modelObservationForAgentCore`は`source.type === "scheduler"`のときだけtargetKindを残すため、scheduler由来のidle、concern-formation、concern-due、scheduled-task、G3結果などで`observation.content.targetKind`が消える。結果として`isIdleEvent`、`resolveEventSkills`、idleのsilence拒否が機能しない。

## Scope

- Scheduler/G3結果を含む内部Eventで、targetKindと必要なsemantic contentをAgent Coreへ渡す。
- `source.type`に依存せず、Eventのsemantic targetKindを安全に保持する。
- idle Eventのrespond必須条件とskill routingが、実際のAgent Core入力で成立するようにする。
- 認証・transport・監査用metadataは従来どおりAgent Coreへ渡さない。
- 設計、prompt、testを更新する。

## Out of scope

- Schedulerのスケジューリング規則の変更。
- transport IDや監査metadataのAgent Coreへの露出。
- 新しいEvent種別の追加。

## Implementation notes

- `schedulerGenerated`やEventの種別からsemantic targetKindを判定できるようにする。
- `modelObservationForAgentCore`はtargetKindだけを残し、transportや内部IDは含めない。
- idle、concern-formation、concern-due、prediction-g3-result、scheduled-taskのrouteを統合テストする。
- 既存のdirect peer/observed observationへは影響させない。

## Acceptance criteria

- [ ] AC-1: scheduler由来の内部Eventで`observation.content.targetKind`がAgent Coreへ届く。
- [ ] AC-2: idle Eventで`isIdleEvent`がtrueになる。
- [ ] AC-3: Event種別ごとのskillが解決される。
- [ ] AC-4: transport ID、receipt、監査metadataはAgent Coreへ渡らない。
- [ ] AC-5: testと設計メモが更新される。

## Tests

- FR-9: scheduler idle Eventがidleのrespond必須条件を通る。
- FR-47: scheduler由来の各Eventで対応skillが解決される。
