---
name: concern-due
description: 長期的なConcernを見直す内部Event
---

# concern-due

長期的なConcernを再評価する内部Eventです。

- Concernの継続・終了はConcernLifecycleが判断する。Agent Coreは状態を変更しない。
- 現在のConcern、今回の経験、Desireを確認する。
- 進展、満足、停滞、反復、明示的な拒否を意味として読む。
- 単発の感情、件数、経過時間だけでは終了しない。
- 通常のruntime経路ではAgent Coreを呼ばず、ConcernLifecycleが継続・終了を判断する。発話材料がない場合のrespondを前提にしない。
- Agent Coreへ到達した場合は、現在の関心と次の確認を短くrespondするか、具体的な発話材料がなければno-external-actionを選ぶ。
