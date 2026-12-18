---
created_at: 2026-12-18
status: done
type: fix
plan: []
requirements: [FR-9, FR-90]
requires: agent
---

# 354 ProcessStateがrest EventでactivityStreakを分断する

## Background

ProcessStateのactivityStreakは直近のRunのdesire.intentionをすべて数えていた。会話の目的設定やidleなどでintentionがrestになるEventが入ると、同じplayの連続が途切れ、boredomが発生しなかった。continuousEngagementも内部Eventで0や1に戻っていた。

## Scope

- activityStreakの計算でrestのRunを飛ばす。
- continuousEngagementを直近のmessage-received Event数として数える。
- Agent Core promptの説明を実態へ合わせる。
- 直近の相手数は使わない。

## Out of scope

- selfInitiatedRatioの意味の変更。
- 新しい内部状態の追加。

## Acceptance criteria

- [x] AC-1: restのRunを挟んでも同じ非rest intentionのactivityStreakが続く。
- [x] AC-2: continuousEngagementが直近の相手メッセージ数を表す。
- [x] AC-3: testが通る。

## Tests

- FR-9: ProcessStateの計算test。


## 実装メモ

- activityStreakでdesire.intentionがrestのRunを飛ばすようにした。
- continuousEngagementを直近のmessage-received Event数へ変更した。
- Agent Core promptとRequirementの説明を更新した。
- unit全体403件、system全体81件が成功した。
