---
created_at: 2026-12-20
status: done
type: change
plan: []
requirements: [FR-9]
requires: agent
---

# 382 未来の接近と未解消原因の時間モデルを決める

起点: [実装レビュー](../docs/work/reviews/2026-12-20-emotion-motivation-implementation-review.md)

## Background

設計では感情の維持・増加を、時間経過だけでなく、期限や未来の接近、同じ刺激の反復、未解消原因、反芻として説明する。現在はEventごとの一律減衰と明示的な再appraisalだけで、未来の接近や未解消原因による維持・増加がない。

## Dependencies

- [378](378-prediction-reward-emotion-input.md)
- [381](381-runtime-emotion-inconsistencies.md)

## Scope

- Event時間とScheduled Task/Predictionが持つ未来情報を、EmotionEpisodeの維持・増加へ使うか決める。
- 未来接近、未解消原因、反復、反芻を既存のProcessState、Prediction、Concern Reviewからどう表現するかを定める。
- 時間プロファイルと減衰率の既存契約との整合を取る。
- 設計メモ、要件、testを更新する。

## Out of scope

- 実際の時間経過による自律的な感情更新。
- 新しい身体感覚の模擬。
- 新しい感情ラベルの追加。

## Implementation notes

- Eventの間で自律的に状態を進化させない現在の決定を維持する。
- 未来接近は、Event、Prediction、Scheduled Taskに含まれる情報として入力する。
- 未解消原因は、Eventの再評価とConcern Review、Reflectionから判断する。
- 具体的な半減期・係数は既存Profilesを出発点にし、挙動をtestする。

## Acceptance criteria

- [x] AC-1: Event時間と未来情報の扱いが設計として明文化される。
- [x] AC-2: 未来接近・未解消原因・反復の少なくとも一つの経路が実装される。
- [x] AC-3: 既存の減衰・残響・解消と矛盾しない。
- [x] AC-4: 設計メモとtestが更新される。

## Tests

- FR-9: Scheduled TaskまたはPredictionの未来情報が感情強度へ反映される。
- FR-9: 未解消原因の再評価が減衰と別の経路で扱われる。

## 実装メモ

- 次のScheduled TaskがEvent時刻から24時間以内なら`futureProximity`を作り、activeなfuture対象Episodeの減衰を保留する。
- 未来の接近で強度を自律的に増やさない。未解消原因は再評価・Concern Review・Reflection、反復はProcessStateで扱う。
- 設計メモ、REQUIREMENTS、Issueの入力元の記述を揃えた。
- レビュー記録: [2026-12-20-issue-382](../docs/work/reviews/2026-12-20-issue-382.md)
