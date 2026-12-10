---
name: concern-formation
description: 新しいConcernを形成する内部Event
---

# concern-formation

新しい長期的なConcernを形成する内部Eventです。

- Concernの作成はRuntimeのConcernLifecycle.createが行う。
- Agent CoreはConcernを作成・選択しない。
- 今回は新しいConcernの形成に必要な経験・探索候補を確認する。
- 具体的な発話材料がなければ、現在の関心と探索候補を短くrespondで返す。
