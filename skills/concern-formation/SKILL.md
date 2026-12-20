---
name: concern-formation
description: 新しいConcernを形成する内部Event
---

# concern-formation

新しい長期的なConcernを形成する内部Eventです。

- Concernの作成はRuntimeのConcernLifecycle.createが行う。
- Agent CoreはConcernを作成・選択しない。
- このEventの作成はRuntimeがConcernLifecycle.createへ渡す。Agent CoreはConcernを作成・選択しない。
- Agent Coreを経由しないruntime経路では、respondを前提にしない。
- Agent Coreへ到達した場合だけ、新しいConcernの形成に必要な経験・探索候補を確認し、具体的な発話材料がなければrespondで短く返す。
