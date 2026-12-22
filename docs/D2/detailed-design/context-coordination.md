# Agent Context Coordinationの設計

- DD-03（FR-2, FR-43, FR-77, FR-91）：長期状態、Event、Desire、Tool chain、Action、経験更新の間で、Contextが受け渡す項目と処理順序を定める。

## 要件との関係

- FR-2、FR-43、FR-77、FR-91、NFR-1、NFR-3、NFR-4、NFR-22

Agentの長期状態・今回のEvent・Desire・Tool chain・Action・経験更新が、
どこで協調し、どこで途切れているかを確認するための図。

対象実装:

- Agent Core: `src/infrastructure/agent/deep-agent-prompt.ts`
- Desire Selector: `src/application/desire-selector.ts`
- Runtime: `src/application/agent-runtime.ts`
- Context: `src/application/context-builder.ts`
- Experience Integration: `src/application/experience-integration.ts`
- Concern Lifecycle: `src/application/concern-deactivation.ts`

---

## 1. 時間軸ごとの役割

```mermaid
flowchart TB
  subgraph Long["長期状態"]
    Concern["Concern<br/>何に関心を向け続けるか"]
    Self["Self / Commitments<br/>価値・役割・守りたいこと"]
    Relationship["Relationship<br/>相手の人物像・関係"]
    Mood["Mood<br/>持続的な情緒"]
  end

  subgraph Mid["会話・Event"]
    Event["Event<br/>今回の事実・依頼・宛先"]
    Gate["Observation / Idle / Peer Gate<br/>扱うか、会話を始めるか"]
    Goal["Conversation Goal<br/>reply chainの目的"]
    Histories["histories<br/>直近の会話"]
  end

  subgraph Short["今回の判断"]
    Selector["Desire Selector<br/>focus / intention"]
    Policy["DesirePolicy<br/>intentionの実行方針"]
    AgentCore["Agent Core<br/>Tool chain / respond"]
    Tools["Tool<br/>読取り・確認・副作用"]
    Respond["respond<br/>唯一の外部Action"]
    Feeling["Feeling<br/>Event終了時の短期感情"]
  end

  subgraph Feedback["経験と更新"]
    EI["Experience Integration<br/>Memory / Relationship / Concern review"]
    Lifecycle["ConcernLifecycle<br/>create / deactivate"]
    Reflection["Reflection<br/>複数経験の整理"]
  end

  Concern --> Selector
  Self --> Selector
  Relationship --> Selector
  Mood --> Selector
  Event --> Gate
  Gate --> Goal
  Goal --> Selector
  Histories --> Selector
  Selector --> Policy
  Selector --> AgentCore
  Policy --> AgentCore
  Goal --> AgentCore
  Histories --> AgentCore
  Self --> AgentCore
  Relationship --> AgentCore
  Mood --> AgentCore
  AgentCore --> Tools
  Tools -->|concern_get| Concern
  Tools --> AgentCore
  AgentCore --> Respond
  AgentCore --> Feeling
  Respond --> EI
  Feeling --> EI
  EI --> Lifecycle
  EI --> Reflection
  Lifecycle --> Concern
  Reflection --> Concern
  EI --> Self
  EI --> Relationship
  Feeling --> Mood
```

### 読み方

- `Concern`は長期的な「何に関心を向けるか」。
- `Desire`は今回のEvent限りの「今何をしたいか」。
- `DesirePolicy`はDesireを実行するためのTool/Action方針。
- `Conversation Goal`はreply chainの目的であり、ConcernやDesireより短い。
- `Feeling`は事実ではなく、表現・Concern review・Mood更新へ影響する。
- `Agent Core`の最終外部Actionは`respond`。

---

## 2. 詳細フロー

```mermaid
flowchart LR
  subgraph Inputs["判断材料"]
    C["currentConcern<br/>focus / motiveKinds"]
    E["event.observation<br/>summary / facts / addressing"]
    H["histories<br/>直近6メッセージ"]
    G["conversation<br/>Goal / mode"]
    S["currentSelf<br/>identity / disposition"]
    R["Relationship"]
    M["Mood"]
    F["recentView.lastFeeling"]
    P["predictionContext"]
    K["runtimeConstraints"]
  end

  subgraph Gate["Agent Core前"]
    OG["Observation Gate<br/>ignore / engage"]
    IG["IdleConversationGate<br/>ignore / initiate / resume"]
    PG["PeerInitiationGate<br/>ignore / initiate"]
    GC["Conversation Goal Composer"]
    DS["Desire Selector<br/>軽量LLM"]
    DP["DesirePolicy<br/>intentionから決定"]
  end

  subgraph Core["Agent Core"]
    AC["Agent Core<br/>Desireを入力として読む"]
    TC["Tool chain<br/>最小限"]
    AR["respond<br/>content / recipient"]
    AF["Feeling"]
  end

  subgraph After["commit後"]
    EI["Experience Integration"]
    CR["Concern review<br/>keep / close"]
    CC["Concern create"]
    MEM["Memory / Relationship更新"]
  end

  E --> OG
  OG -->|engage| IG
  OG -->|ignore| Stop["記録して終了"]
  IG --> GC
  IG -->|initiate / resume| GC
  PG --> GC
  GC --> DS
  C --> DS
  E --> DS
  H --> DS
  G --> DS
  S --> DS
  R --> DS
  M --> DS
  DS --> DP
  DS --> AC
  DP --> AC
  C --> AC
  E --> AC
  H --> AC
  G --> AC
  S --> AC
  R --> AC
  M --> AC
  F --> AC
  P --> AC
  K --> AC
  AC --> TC
  TC --> AC
  AC --> AR
  AC --> AF
  AR --> EI
  AF --> EI
  EI --> CR
  EI --> MEM
  CR -->|close| CC
  CC --> C
  MEM --> C
  MEM --> R
  AF --> M
```

---

## 3. 各要素がTool chainとActionへ与える影響

| 要素 | 主な影響 | Tool chainへの影響 | Actionへの影響 |
|---|---|---|---|
| Concern | 何に関心を向けるか | 直接は選ばない。Desire Selectorの方向を変える | 直接は選ばない。背景になる |
| Desire | 今回何をしたいか | `DesirePolicy`を通じて使うToolを決める | respondの内容・宛先を方向づける |
| DesirePolicy | intentionをどう実行するか | Tool種別、探索の停止条件を決める | 発話内容の方針を決める |
| Conversation Goal | reply chainの目的 | 会話に必要な確認Toolを選ぶ | 話の範囲・継続判断を制約する |
| Event | 今回の事実・依頼 | 必要な確認Toolを決める | 回答・宛先の現在事実になる |
| histories | 直近の連続性 | 重複確認を減らす | 会話のcontinuityを保つ |
| Feeling | 今回の情緒 | Tool選択には直接使わない | 表現の温度・保護/回避に影響 |
| Mood | 持続的な情緒 | 探索の構えに影響 | 表現の構えに影響 |
| Self | 価値・役割 | self_get等の確認対象を決める | 表現・制約に影響 |
| Relationship | 相手理解 | relationship/interaction Toolを選ぶ | connect/protectの内容に影響 |
| Prediction | 未来の仮説 | 追加確認のきっかけになる | 仮説として言及可能。事実にはしない |
| Constraints | 上限・禁止 | 使えるTool/操作を制限する | respondの内容を制限する |

---

## 4. 決定の階層

Agent Coreは優先順位を再判定するのではなく、決定済みの入力を最終出力へ変換する。

```mermaid
flowchart TB
  C["Concern<br/>長期の関心方向"]
  G["Conversation Goal<br/>会話の目的・範囲"]
  D["Desire<br/>今回の向き"]
  P["DesirePolicy<br/>実行方針"]
  E["Event<br/>現在の事実"]
  K["runtimeConstraints<br/>制約"]
  A["Agent Core<br/>Tool chain / respond / Feeling"]

  C --> D
  G --> D
  E --> D
  D --> P
  P --> A
  E --> A
  K --> A
```

Agent Coreが決めること:

```text
- 実際に使うTool
- Toolの順序・入力
- 探索を止めるタイミング
- respondのcontentとrecipient
- Feeling
```

Agent Coreが再決定しないもの:

```text
- Concern
- Conversation Goal
- Desire
- DesirePolicy
```

これは禁止指示ではなく、入力構造上の責務分離である。
## 5. 確認観点

### 長期 → 短期

- [x] ConcernがDesire Selectorへ渡る
- [x] Self / Relationship / MoodがDesire Selectorへ渡る
- [x] Conversation GoalがDesire Selectorへ渡る
- [x] historiesがDesire Selectorへ渡る
- [x] Desire SelectorのDesireがAgent Coreへ渡る
- [x] DesirePolicyがAgent Coreへ渡る
- [x] ConcernがAgent Coreの背景として渡る
- [x] lastFeelingがAgent Coreへ渡る

### 短期 → 行動

- [x] DesirePolicyがTool chain方針を持つ
- [x] EventがTool必要性を決める
- [x] Agent CoreのActionはrespond中心
- [x] respondの宛先をEvent/Conversationから決める

### 行動 → 長期

- [x] currentDesireがExperience Integrationへ渡る
- [x] currentDesireがConcern reviewへ渡る
- [x] currentDesireがConcern createへ渡る
- [x] FeelingがMood/Concern reviewへ渡る
- [x] Memory/RelationshipがExperience Integrationで更新される

---

## 6. 現時点の途切れ・重複候補

### 途切れ候補

1. **Feeling → Desire Selector**
   - Desire SelectorはMoodを受け取るが、`previousAssessment.lastFeeling`は受け取らない。
   - Feelingを今回のDesire選択に使う設計なら、ここは未接続。
   - 現状はFeelingをAgent Coreの表現とConcern reviewにだけ使う設計。

2. **DesireのTool結果による修正**
   - DesireはAgent Core前に確定し、Agent CoreはDesireを変更しない。
   - Tool結果がDesireの前提を覆した場合、DesireとActionがずれる可能性がある。
   - 修正するなら、Desire Selectorの再実行か、Agent Coreに限定した再選択が必要。

3. **DesirePolicyの生成元**
   - 現在はintentionから決定的に生成する。
   - intentionとpolicyの対応が増えると、policy tableの保守が必要。

### 重複候補

1. **Observation GateとIdle/Peer Gate**
   - Observation Gateは観測のengage/ignore。
   - Idle/Peer Gateは会話開始・再開の判断。
   - 役割は異なるが、同じEventで連続して判断するため、ログ上は重複して見える。

2. **Concern reviewとExperience Integration**
   - Experience Integrationは経験を確定し、Concern reviewを起動する。
   - Concernのkeep/close判断はConcernLifecycleが行う。
   - 判断主体は分離されているが、同じ経験を両方が読むため、根拠の重複に見える。

3. **historiesとConversation Goal**
   - historiesは直近の会話、Goalはreply chainの目的。
   - 同じ会話を別の抽象度で扱うため、内容が重複して見えることがある。

### 現状の結論

```text
長期 → Desire Selector → Desire/Policy → Agent Core → respond
  → currentDesire → Concern review/create
  → Memory/Relationship/Mood更新
```

という主経路は接続されている。

未接続・要検討は、

```text
Feeling → Desire Selector
Tool結果 → Desire修正
```

の2点。
