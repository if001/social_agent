---
created_at: 2026-12-20
status: created
type: bug
plan: []
requirements: [FR-9, FR-43, FR-129]
requires: agent
---

# 389 Concern更新と後継Concern作成へEmotionEpisode snapshotを一貫して渡す

起点: [再レビュー](../docs/work/reviews/2026-12-20-emotion-motivation-implementation-review-2.md) H6

## Background

Concern ReflectorはEmotionEpisode snapshotを受け取るが、focus/motiveKindsを実際に書き換える`ConcernUpdateGenerator`には`emotionEpisodes`がない。Reflectionのdeactivate後の後継作成はsnapshotを渡さずDBを読み直し、post-eventのdeactivate後のcreateはclose前のactive snapshotを渡している。F_CのE_{t+1}入力とclose→successorの状態整合が部分的にしか成立しない。

## Scope

- ConcernUpdateGeneratorの入力へEmotionEpisode snapshotを渡す。
- Reflectionの後継Concern作成でReflection開始時点のsnapshotを渡す。
- deactivate後のcreateでは、closeでresidual化した後のEpisode状態を使う。
- post-eventのdeactivate/createで同じsnapshotを使い回さない。
- testと設計メモを更新する。

## Out of scope

- Concernの作成・更新判断の閾値。
- EmotionEpisodeの保存形式変更。
- Concern Reviewの別経路の追加。

## Implementation notes

- 更新生成は、Reflectorが見たsnapshotと同じEmotionEpisode viewを使う。
- close処理が返す実際のEpisode状態をcreateへ渡すか、DBから再読込みする。
- post-event Reviewが使うsnapshotと、close後createが使うsnapshotを区別する。
- 後継Concern作成がclose前のactive Episodeを見ないことをtestする。

## Acceptance criteria

- [ ] AC-1: ConcernUpdateGeneratorがReflection snapshotのEmotionEpisodeを受け取る。
- [ ] AC-2: Reflectionの後継Concern作成がReflection開始時点のsnapshotを使う。
- [ ] AC-3: post-eventのclose後createがresidual化後のEpisode状態を使う。
- [ ] AC-4: pending再試行でもsnapshotの整合が保たれる。
- [ ] AC-5: testと設計メモが更新される。

## Tests

- FR-9: Concern updateがEmotionEpisodeを根拠にできる。
- FR-129: close後の後継Concernがclose前のactive Episodeを見ない。
