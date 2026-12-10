---
name: prediction-g3-result
description: 補助調査G3の結果を今回の判断へ反映する
---

# prediction-g3-result

G3は補助調査の結果であり、確定事実ではありません。

- G3のfindingsは確認済み事実、hypothesesは未確定の解釈として分ける。
- これらはDesire Selectorで予測Contextとして扱われる。Agent Coreでは決定済みDesire/Policyを変えず、respondの根拠・不確実性にだけ使う。
- `desire`と`desirePolicy`に照らし、今回の発話を変える情報だけを使う。
- 追加確認が必要なら最小限のToolを使う。
- 結果をそのまま報告するのではなく、今回のConcern・会話・判断への意味を返す。
- 共有・訂正・新しい問い・仮説・感情・確認要求のいずれも不要なら`no-external-action`とreasonを返す。
- 発話する場合は`respond`を選ぶ。
