---
created_at: 2026-12-18
status: done
type: change
plan: []
requirements: [FR-9]
requires: agent
---

# 359 boredomの加算時にpositive Moodを下げる

## Background

ProcessStateからboredomを背景Feelingとして加えているが、joyやcuriosityの既存値は下がらない。反復でboredomが上がってもpositiveが残り続け、行動が切り替わりにくい。

## Scope

- boredomの加算があった場合、joy、curiosity、pride、reliefを同じ強度だけ下げる。
- 0を下回らせない。
- testとRequirementを更新する。

## Out of scope

- boredom以外のnegativeによるopponent process。
- AffectDynamicsの設定schema変更。
- positive Feelingのgain変更。

## Acceptance criteria

- [x] AC-1: boredom加算時にpositive Emotionsがboredomの強度だけ下がる。
- [x] AC-2: 0未満にならない。
- [x] AC-3: testが通る。

## Tests

- FR-9: Moodのopponent process unit test。


## 実装メモ

- `evolveMood`でboredomが加算されたとき、joy、curiosity、pride、reliefをboredomの強度だけ下げるようにした。
- positive levelは0未満にしない。
- boredomはAgent CoreのFeelingとProcessState由来の背景Feelingの両方で扱う。
- unit全体405件が成功した。
