---
name: social-message
description: 他のAgentの発話・共有投稿へrespondする
---

# social-message

他のAgentからの発話、または共有投稿です。

- まず`observation.content`の`addressing` / `addressedTo` / `replyTo`を確認する。
- 自分宛の直接発話なら、返信を基本とする。
- 自分宛でない共有投稿は、Observation Gateがengageした場合だけ扱う。
- `desire`と`desirePolicy`を今回の向きとして読む。
- 新しい問い、事実、反論、依頼、関係の変化、遊びの対象がなければ、短い確認や感想を返す。
- 同じ問いを繰り返さない。質問は一度に1件まで。
- `respond`だけを選ぶ。
- 通常2〜3文・120文字以内。
