---
created_at: 2026-12-18
status: done
type: change
plan: []
requirements: [FR-9, FR-90]
requires: agent
---

# 355 反復activityをwindowで判定し、shiroのpositive Mood上限を下げる

## Background

「play 5回、訂正1回、play 5回」のようなケースでは、activityStreakが訂正でリセットされる。直近window内の同じintentionの回数と割合を見れば、playが続いていることを判定できる。

また、shiroのMoodはjoyとcuriosityが20程度まで上がり、boredomが5程度では上位に出ない。positiveの上限を下げる。

## Scope

- ProcessStateへrecentActivityCount、recentActivityShare、interruptionCountを追加する。
- activityStreakは残し、window内の同じintentionの回数と割合を別に計算する。
- shiroのjoyとcuriosityのmaxLevelを10にする。
- Agent Core promptとRequirementsを更新する。

## Out of scope

- positive Feelingのgain減少。
- other AgentのMood上限変更。
- 直近の相手数の計測。

## Acceptance criteria

- [x] AC-1: play 5回、challenge 1回、play 5回をrecentActivityCount 10、interruptionCount 1として判定できる。
- [x] AC-2: shiroのjoyとcuriosityのMood上限が10になる。
- [x] AC-3: testが通る。

## Tests

- FR-9: ProcessStateのwindow計算とMood上限のUnit test。


## 実装メモ

- recentActivityCount、recentActivityShare、interruptionCountを追加した。
- recent windowを直近12件の非rest Runとし、訂正を挟んでもplay回数を判定できるようにした。
- 背景boredomはactivityStreakとwindow判定の大きい方を採用する。
- shiroのjoyとcuriosityのMood上限を10にした。
- unit全体404件、system全体81件が成功した。
