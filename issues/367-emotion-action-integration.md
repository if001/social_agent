---
created_at: 2026-12-19
status: done
type: change
plan: []
requirements: [FR-3, FR-9, FR-87, FR-90]
requires: agent
---

# 367 EmotionEpisodeをAgent Core・Desire・Actionの閉ループへ組み込む

起点: [感情の概念整理](../docs/work/notes/2026-12-19-emotion-concept.md)

## Background

対象付き感情Episodeを追加しても、Agent Coreの出力、Desire Selector、ProcessState、Actionの表れ方へ接続しなければ行動は変わらない。Event評価からEpisodeを作り、Episodeを注意・Desire・Action・表れ方へ反映し、Action結果を次のEventで評価する。既存のMood、Feeling、AffectDynamicsはここで参照をなくして削除する。

## Dependencies

- [366](366-emotion-episode-core.md)

## Scope

- Agent CoreのFeeling出力を、対象付き感情評価と解消へ置き換える。
- Agent Core入力へ現在のactive/residual Episodeを渡す。
- Desire SelectorのMood入力をEmotionEpisodeへ置き換える。
- RuntimeでAgent Coreの評価、解消、ProcessState由来の評価を適用する。
- ProcessStateの背景Feelingを、現在の活動へのboredomなど対象付き評価へ置き換える。
- Actionの表れ方をEmotionEpisodeから決める。
- 既存Mood、Feeling、AffectDynamicsの設定と参照を削除する。
- 旧`agent_states.mood`、`mood_vector`を削除する。
- 既存データの移行をせず削除する。

## Out of scope

- 既存の不正な人物モデルデータ修復。
- Debug UIの最終デザイン。
- ReflectionのPersonModel汚染修正。

## Implementation notes

- Agent Coreの感情評価はIDを返させず、対象の種類と自然言語ラベルを返させる。Runtimeが現在のEventと会話から解決できる対象だけcanonical参照を付ける。
- 感情の解消は、Agent Coreが現在のactive Episodeに対応する対象・感情を指定して返す。
- Mood→Feelingの更新やper-agent AffectDynamics設定は残さない。
- Actionは感情から直接決定せず、注意、Desire、実行可能なAction、表れ方へ段階を分ける。

## Acceptance criteria

- [x] AC-1: Event評価からEmotionEpisodeが作られる。
- [x] AC-2: active EpisodeがDesire SelectorとAgent Coreへ渡る。
- [x] AC-3: 解消された対象のEpisodeがdirected行動へ使われず、残響は表れ方へ影響する。
- [x] AC-4: ProcessStateが対象付きのboredomなどを作り、Agent Coreと二重に生成しない。
- [x] AC-5: 旧Mood / Feeling / AffectDynamicsの型・列・設定が残らない。

## Tests

- FR-3: Agent Coreの感情評価と解消のcontract test。
- FR-9: 閉ループのsystem test。
- FR-87: 感情からDesireとActionへの反映test。
- FR-90: Agent Core / Desire Selectorの入出力test。
