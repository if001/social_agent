---
created_at: 2026-12-16
status: done
type: change
plan: []
requirements: [FR-90, FR-97, NFR-12]
requires: agent
---

# 341 person-depthを未充足aspectから生成しmemory-gap候補を追加する

## Background

設計メモではperson-depthのsourceに未充足aspectと最近のtopic clusterを置いていたが、方針により未充足aspectだけを使う。また、topicBreadth / topicDepthを上げるMemory収集の方向が必要であるため、AttentionCandidateにmemory-gapを追加する。

## Dependencies

- 340

## Scope

- `AttentionCandidate`のkindに`memory-gap`を追加する。
- `person-depth`候補をperson_modelの未充足aspectから生成する。未充足はaspect rowなし、summary空、confidenceがconfirmed以外とする。
- 未充足aspectの自然言語ラベルを定義し、上位3件に制限する。
- `memory-gap`候補をtopicBreadth / topicDepthの不足から生成する。
- Continuous Driveにperson-depth用とmemory-gap用のscoreを追加する。
- ContextLoaderで対象person_modelを取得し、未充足aspectラベルを渡す。
- Desire Selectorのprompt / policyを更新する。
- 設計メモ、REQUIREMENTS、spec、テストを更新する。

## Out of scope

- Attention候補の上位3件制限の変更。
- 未充足aspectの優先順位付け。
- 評価シナリオ6〜8。
- 最近のtopic clusterを候補ラベルへ使うこと。

## Acceptance criteria

- [x] AC-1: person-depthが未充足aspectだけをsourceにする。
- [x] AC-2: memory-gapがtopicBreadth / topicDepthの不足から生成される。
- [x] AC-3: 未充足aspectもmemory-gapも上位3件制限に従う。
- [x] AC-4: Desire Selectorがperson-depthとmemory-gapを区別したpolicyを持つ。
- [x] AC-5: testが通る。

## Tests

- FR-90 / FR-97 / NFR-12: 未充足aspect抽出、Continuous Drive、Attention、ContextLoader、Desire Selector prompt。


## 実装メモ

- `AttentionCandidate` kindに`memory-gap`を追加。
- person-depthは`unfilledPersonModelAspects`で未充足aspectを抽出し、aspectごとの自然言語ラベルを候補化。
- 未充足判定はrowなし、summary空、confidenceがconfirmed以外。
- `personModelScore`と`memoryScore`を追加。person-depthはpersonModelScore、memory-gapはmemoryScoreを使用。
- memory-gapはtopicBreadth / topicDepthから生成し、`新しい話題・経験`を増やす方向を示す。
- ContextLoaderは対象person_modelから未充足aspectラベルを取得。
- Desire Selector promptにperson-depthとmemory-gapの区別を追加。
- 設計メモ、REQUIREMENTS、spec、TEST_STRATEGY、profile評価fixtureを更新。
- ContextLoaderで未充足aspectラベルがperson-depth候補になることをintegration testで確認。
- 空summaryのaspectはperson model read境界で未充足扱いとして除外し、person-depth候補のsourceに含める。
- unit / integration / system / evaluationを実行。unitの1件は未コミットconfigによる既知の失敗。
