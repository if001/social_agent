---
created_at: 2026-12-18
status: done
type: change
plan: []
requirements: [FR-9]
requires: agent
---

# 363 Agent CoreのFeelingをEventへ限定し、positive感情の方針を追加する

## Background

Agent Coreのpromptが、ProcessStateのactivityStreak、recentActivityCount、toolCallLoad、同じplay・Concern・会話の反復からboredomを出すよう指示していた。RuntimeのprocessStateFeelingも同じ反復からbackground Feelingを作るため、boredomが二重に加算される。

Agent Coreが今回のEventのFeelingを返す責務は維持する。連続・反復によるboredomの判定だけをRuntimeへ移す。また、joy、curiosity、pride、reliefなどのpositive Feelingを返す条件がpromptになかったため、negative Feelingと同じ形式で追加する。

## Scope

- Agent Core promptから、ProcessStateの数値と会話の反復からboredomを出す指示を削除する。
- Event内容に直接基づくboredomの限定方針を残す。
- joy、curiosity、pride、relief、surpriseの方針を追加する。
- Requirement、testを更新する。

## Out of scope

- Runtimeの`processStateFeeling`の変更。
- Desire Selectorの変更。
- Feeling schemaの変更。

## Acceptance criteria

- [x] AC-1: Agent CoreがProcessStateの反復数値からboredomを生成する指示を持たない。
- [x] AC-2: Agent Coreは今回のEventに基づくFeelingを返す方針を維持する。
- [x] AC-3: positive Feelingの方針が全対象に追加される。
- [x] AC-4: testが通る。

## Tests

- FR-9: Agent Core prompt test。


## 実装メモ

- Agent Core promptから`activityStreak`、`recentActivityCount`、`toolCallLoad`、同じplay・Concern・会話の反復を根拠にboredomを生成する指示を削除した。
- Event内容に直接基づくboredomは残し、連続・反復によるboredomはRuntimeのbackground Feelingへ任せると明記した。
- joy、curiosity、pride、relief、surpriseのFeeling方針を追加した。
- Agent Core prompt test、process-state test、typecheckが成功した。
