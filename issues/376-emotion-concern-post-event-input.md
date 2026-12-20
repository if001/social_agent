---
created_at: 2026-12-20
status: done
type: change
plan: []
requirements: [FR-9, FR-43, FR-129]
requires: agent
---

# 376 Event後のConcern Reviewと作成へEmotionEpisodeを渡す

起点: [実装レビュー](../docs/work/reviews/2026-12-20-emotion-motivation-implementation-review.md)

## Background

設計の`F_C`は`C_{t+1}=F_C(C_t,E_{t+1},Experience_t,Reflection_t)`とする。しかし現在、Experience Integration後のConcern ReviewとConcern作成はEmotionEpisodeを受け取らない。感情の反復・強度からConcernを判断する入力経路がない。

## Dependencies

なし。

## Scope

- Experience Integrationの入力に、Event反映後のEmotionEpisode集合を持たせる。
- ConcernReviewInputとConcern作成Contextへ、現在のEmotionEpisode viewを渡す。
- Concern ReviewのpromptとConcern作成promptへ、感情Episodeを判断材料として使う方法を追加する。単一Eventの一時的な感情だけでConcernを閉じたり作ったりしない。
- Experience Integrationのpending再試行でも同じEmotionEpisode入力を使えるようにする。
- 関連するmodel input、test、設計メモを更新する。

## Out of scope

- ReflectionのEmotionEpisode入力（Issue 377）。
- 感情からConcernを作る具体的な閾値の決定。
- Prediction誤差から感情評価への入力。

## Implementation notes

- `F_C`の既存のConcernLifecycle、ExperienceIntegration、Reflectionの境界を維持し、EmotionEpisodeから直接Concernを書き換えない。
- 感情Episodeは、対象・状態・強度・原因が分かるmodel viewで渡し、内部IDをモデルへ出さない。
- Event反映後のEpisodeは、Agent Runtimeが既に計算したEmotionEventResultの更新後集合を使う。Experience Integrationのpending再試行でも同じ入力を使えるよう、保存済みintegration inputへ含める。
- Concern Review/Creationは、感情Episodeを補助根拠として扱い、既存のDesire、Experience、Memory、Observationを置き換えない。
- 感情からConcernへの変更は、既存のConcernLifecycle.create/deactivateだけが行う。

## Acceptance criteria

- [x] AC-1: 通常のpost-event経路で、Concern ReviewはEvent反映後のEmotionEpisode viewを受け取る。
- [x] AC-2: Concern作成Contextも同じEmotionEpisode viewを受け取る。
- [x] AC-3: Experience Integrationのpending再試行でもEmotionEpisode入力が復元される。
- [x] AC-4: 感情EpisodeはmodelへID-freeで渡り、Concernの直接更新には使われない。
- [x] AC-5: prompt、test、設計メモが更新される。

## Tests

- FR-9: post-eventのConcern Reviewが現在の感情Episodeを受け取る。
- FR-43: Concern作成Contextが感情Episodeを認識する。
- FR-129: 感情Episodeの入力だけではConcernを直接作成・終了しない。

## 実装メモ

- Agent RuntimeはEvent反映後の`EmotionEventResult.episodes`をExperience Integrationへ渡す。
- そのsnapshotを`experience_integrations.input`へ保存し、pending再試行で復元する。
- Concern Reviewはpost-eventのsnapshotから、Concern作成はpost-eventのsnapshotまたは現在のDB状態からEmotionEpisode viewを受け取る。
- Concern Reviewと作成Contextは`toEmotionEpisodeView`でID-freeのviewにし、最大12件に制限する。
- PromptへemotionEpisodesを補助根拠として扱う説明を追加し、直接Concernを更新する経路は追加していない。
- 設計メモにこの入力経路を追記した。
- レビュー記録: [2026-12-20-issue-376](../docs/work/reviews/2026-12-20-issue-376.md)
