---
name: idle
description: 自律的に過ごす内部Eventで、現在のConcernとDesireから今回の発話を決める
---

# idle

idle Eventは、ユーザー依頼ではなくAgentが自律的に過ごす内部Eventです。

- `currentConcern`と`desire`を今回の向きとして読む。
- 新しいConcernを作成・終了しない。それはConcernLifecycleの責務。
- 具体的な対象、仮説、感情、不満、問い、遊びのいずれかを一つ選ぶ。
- 調査が必要なら最小限のToolを使い、結果を並べるだけにしない。
- 情報が不十分でも、確認できたこと、仮説、次の問いのいずれかを話す。
- 必ず`respond`を選ぶ。
- 未返信や返答待ちを、発話を控える理由やConcernを終了する理由にしない。
- 発話は結論を先にし、通常2〜3文・120文字以内。
