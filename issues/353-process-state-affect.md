---
created_at: 2026-12-17
status: done
type: change
plan: []
requirements: [FR-9, FR-90, FR-123]
requires: agent
---

# 353 観測可能なプロセス状態をMoodへ反映する

## Background

Agentはプロセスであり、体を持たない。空腹や身体疲労は扱えないが、連続接触、同じactivityの反復、自分の自発Event比率、直近のTool実行量は観測できる。これらを過大評価し、Eventが肯定的でもboredomやangerなどのnegative affectをMoodへ反映する。

## Scope

- ContextLoaderが直近のEventとRunからProcessStateを作る。
- ProcessStateをAgent Core入力へ追加する。
- ProcessStateからboredomとangerの背景Feelingを作り、Moodへ加える。
- Agent CoreとDesire SelectorがProcessStateを使えるようにする。
- 直近の相手数は固定なので信号に使わない。

## Out of scope

- 身体疲労、空腹、睡眠の模擬。
- 相手数、Discord ID、会話IDの追加。
- ProcessStateを永続化すること。

## Acceptance criteria

- [x] AC-1: 同じplayの連続、連続接触、自発Event比率、Tool実行量からProcessStateが作られる。
- [x] AC-2: ProcessStateがAgent Core入力に含まれる。
- [x] AC-3: 同じactivityの反復でMoodへboredomを加える。
- [x] AC-4: 連続接触中に自発Event比率が低い場合、Moodへangerを加える。
- [x] AC-5: testが通る。

## Tests

- FR-9, FR-90: ProcessStateの計算とMood加算をunit testで確認する。
- FR-9: Agent Core promptがProcessStateを扱うことを確認する。


## 実装メモ

- `ProcessState`を追加し、直近のRunから同じintentionの連続、連続接触、自発Event比率、Tool実行量を計算した。
- 直近の相手数は固定のため、ProcessStateへ含めていない。
- ProcessStateをAgent Core入力とpromptへ追加した。
- 同じintentionの反復からboredom、連続接触と低い自発Event比率からangerを背景FeelingとしてMoodへ加えるようにした。
- Agent CoreのFeelingもProcessStateの小さな変化を過大評価するよう更新した。
- unit全体403件、system全体81件が成功した。
