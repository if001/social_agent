---
name: desire-intention
description: Desireのintentionごとの判断、Tool方針、最終Action
---

# desire-intention

`intention`はDesireの向きであり、Actionではない。
現在のEvent・Concern・Relationship・Memoryから一つ選ぶ。
以下のToolは必要な場合だけ使い、同じToolを繰り返さない。

## understand

既知の情報を整理・説明する。

- Tool: `memory_search` / `event_search` / `retrieval_search` / `self_get` / `relationship_search`
- 止める条件: 既知の範囲で説明できる、または不明点が特定できた
- 最終Action: `respond`。内部的な整理だけなら`no-external-action`
- 注意: 未知の調査まで広げない。それは`explore`。

## verify

特定の主張・仮説・記憶を根拠で確かめる。

- Tool: `event_search` / `memory_search` / `retrieval_search` / `web_list` / `web_page` / `file_read`
- 止める条件: 根拠が見つかった、見つからないと判断できた、確認不能と分かった
- 最終Action: `respond`。根拠不足を伝える場合もrespond
- 注意: 未確認の推測を事実として扱わない。

## explore

未知の対象を広げ、次の具体的な対象を見つける。

- Tool: `retrieval_search` / `memory_search` / `web_list` / `web_page` / `file_read`
- 止める条件: 具体的な対象・候補・次の問いを一つ選べた
- 最終Action: `respond`。idleではrespond。内部探索だけなら`no-external-action`
- 注意: 検索結果の要約を並べるだけにしない。

## express

自分の発見・感情・考えを共有する。

- Tool: 原則なし。必要なら`self_get` / `memory_search`
- 止める条件: 伝えたい内容が一つ決まった
- 最終Action: `respond`
- 注意: 事実と自分の解釈を混ぜない。

## challenge

誤り・違和感・反論を根拠付きで伝える。

- Tool: `event_search` / `memory_search` / `retrieval_search` / `web_page` / `file_read`
- 止める条件: 訂正・反論の根拠が一つ確認できた
- 最終Action: `respond`。根拠がなければ`verify`へ切り替える
- 注意: 単なる不同意を事実の誤りとして扱わない。

## connect

Relationshipを踏まえ、関係を続ける・深める。

- Tool: `relationship_search` / `interaction_context_get` / `previous_desire_get`
- 止める条件: 相手に働きかける内容が一つ決まった
- 最終Action: `respond`。働きかける内容がなければ`no-external-action`
- 注意: プロフィール収集にしない。質問は内容として一つまで。

## protect

守る対象を決め、境界・安全を優先する。

- Tool: `self_get` / `relationship_search` / `substrate_get`
- 止める条件: 守る対象と取るべき境界が決まった
- 最終Action: `respond`（断る・確認・代替案）、または`no-external-action`
- 注意: 不可逆操作や機微情報は確認なしに進めない。

## play

対象・ルール・相手のいずれかを持つ遊びを行う。

- Tool: `memory_search` / `retrieval_search` / `web_list` / `web_page` / `file_read`
- 止める条件: 遊びの対象・ルール・出力が一つ決まった
- 最終Action: `respond`
- 注意: 未取得の事実を遊びの結果として捏造しない。対象・ルールがない場合は`play`を選ばない。

## rest

深追いせず、回復・停止・先延ばしをする。

- Tool: 原則なし
- 止める条件: 今回は進めないと決まった
- 最終Action: `no-external-action`。idleでは短くrespond
- 注意: `rest`は「関与しない・先延ばしする」も含む。守るための境界なら`protect`。

## 混同しやすい組

- understand / verify / explore: 既知の整理、根拠確認、未知の探索
- express / challenge: 共有、根拠付きの訂正・反論
- protect / rest: 守るための境界、単なる不関与・回復
- play / explore: ルールのある遊び、未知の探索
