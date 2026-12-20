---
created_at: 2026-12-20
status: done
type: change
plan: []
requirements: [FR-9, FR-129]
requires: agent
---

# 377 ReflectionのConcern更新へEmotionEpisodeを渡す

起点: [実装レビュー](../docs/work/reviews/2026-12-20-emotion-motivation-implementation-review.md)

## Background

設計の`F_C`はReflectionもConcern更新の入力に含める。しかしReflectionInputとConcern ReflectorのContextにはEmotionEpisodeがなく、複数Eventの感情の反復をReflectionからConcernへ反映できない。

## Dependencies

- [376](376-emotion-concern-post-event-input.md)

## Scope

- ReflectionInputへ、Reflection開始時点のID-free EmotionEpisode viewを追加する。
- Concern ReflectorのpromptとContextへ感情Episodeを渡す。
- ReflectionのsnapshotにEmotionEpisodeを保存し、retry時も同じ入力を使えるようにする。
- 単一Eventの感情ではなく、複数Eventの反復・強度・causeの未解消をConcern更新の根拠として扱う。
- 設計メモとtestを更新する。

## Out of scope

- post-event Concern Review（Issue 376）。
- 感情の発生速度・未来接近のモデル。
- Concernの作成・終了を感情Episodeから直接行うこと。

## Implementation notes

- Reflectionの全targetへ同じEmotionEpisodeを渡す必要はない。Concern Reflectorと、必要ならSelf/Relationshipの判断材料に限定して渡す。
- EmotionEpisodeはReflection開始時点のsnapshotとして保存し、retryで再読込みして変わらないようにする。
- ReflectionはEmotionEpisodeを直接書き換えず、ConcernLifecycleだけがConcernを更新する。
- 感情情報はID-freeのviewで渡す。

## Acceptance criteria

- [x] AC-1: ReflectionInputとConcern Reflectorの入力にEmotionEpisode viewがある。
- [x] AC-2: Reflectionのretryで同じEmotionEpisode snapshotを使う。
- [x] AC-3: ReflectionからConcernへの更新は既存のConcernLifecycle経路を使う。
- [x] AC-4: promptとtestが感情Episodeを根拠にできることを確認する。

## Tests

- FR-9: ReflectionのConcern Contextが現在の感情Episodeを受け取る。
- FR-129: Reflection retryでEmotionEpisode snapshotが保持される。

## 実装メモ

- ReflectionInputへReflection開始時点のID-free EmotionEpisode viewを保存する。
- Concern Reflectorの実入力へemotionEpisodesを渡し、promptとreflection-concern skillで補助根拠として扱う。
- 保存済みrun、refresh、pending runの再試行でsnapshotを保持する。
- 単発の感情だけでConcernを終了せず、Concern更新は既存のConcernLifecycle経路だけを使う。
- 設計メモにReflectionのsnapshot保持を追記した。
- レビュー記録: [2026-12-20-issue-377](../docs/work/reviews/2026-12-20-issue-377.md)
