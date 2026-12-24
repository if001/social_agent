# Agentのレイヤー設計

- D-53：Agentは長期状態、会話、予測、Desire、Agent Core、出力・経験更新の層を持ち、各層の出力を次の層の入力へ接続する。

## 要件との関係

- FR-2、FR-3、FR-43、FR-48、FR-62、NFR-3、NFR-22

本書は、現在の実装を「長期状態 → 会話 → 予測 → Desire → Agent Core → 出力・経験更新」のレイヤーとして整理したものである。
各レイヤーの出力が、どのレイヤーの入力へ紐づくかを確認するための資料であり、実装の詳細仕様ではない。
実装ブロックの構造は[system-implementation.md](system-implementation.md)、予測の設計は[prediction.md](prediction.md)を参照する。

## 1. 全体像

```mermaid
flowchart TB
  subgraph Long["長期状態"]
    Self["Self / Commitments<br/>価値・役割・約束"]
    Concern["Concern<br/>focus / motiveKinds"]
    Relationship["Relationship<br/>相手理解"]
    Emotion["EmotionEpisode<br/>対象付き感情・残響"]
  end

  subgraph Conversation["会話Context"]
    Event["Event<br/>今回の事実・依頼・宛先"]
    Goal["Conversation Goal<br/>reply chainの目的・mode"]
    Histories["histories<br/>直近の会話"]
  end

  subgraph Prediction["予測レイヤー"]
    G12["G1/G2<br/>言語形式・意味/会話行為の予測<br/>predictions / evaluations / investigation"]
    G3["G3<br/>意図・信念・関係の調査<br/>findings / hypotheses / evaluations"]
    PC["PredictionContext<br/>前回予測・評価・G3"]
  end

  subgraph Decision["Desireレイヤー"]
    DS["Desire Selector<br/>focus / intentionを決める"]
    Desire["Desire<br/>今回の対象と向き"]
    Policy["DesirePolicy<br/>intentionの実行方針"]
    Expression["expressionPolicy<br/>感情と社会性による語調・強さ"]
  end

  subgraph Output["最終出力"]
    AC["Agent Core<br/>Tool chain / respond / EmotionAssessment"]
    Action["Action<br/>respond / G3結果のみno-external"]
    Assessment["EmotionAssessment<br/>対象付き感情評価・解消"]
  end

  subgraph Feedback["経験・長期更新"]
    EI["Experience Integration<br/>Memory / Relationship / Concern review"]
    CL["ConcernLifecycle<br/>create / update / deactivate"]
    Reflection["Reflection<br/>複数経験の長期統合"]
  end

  Self --> DS
  Concern --> DS
  Relationship --> DS
  Emotion --> DS
  Emotion --> Expression
  Event --> DS
  Goal --> DS
  Histories --> DS
  Event --> G12
  G12 --> PC
  G12 -->|investigation| G3
  G3 --> PC
  PC --> DS
  DS --> Desire
  DS --> Policy
  DS --> Expression
  Desire --> AC
  Policy --> AC
  Expression --> AC
  Event --> AC
  Goal --> AC
  Histories --> AC
  Self -. self_get .-> AC
  Relationship -. relationship_search .-> AC
  AC --> Action
  AC --> Assessment
  AC -. concern_get .-> Concern
  Action --> EI
  Assessment --> EI
  Assessment --> Emotion
  EI --> CL
  EI --> Relationship
  CL --> Concern
  Reflection --> Self
  Reflection --> Concern
  Reflection --> Relationship
```

## 2. レイヤーごとの責務

| レイヤー | 入力 | 出力 | 主な決定者 |
|---|---|---|---|
| 長期状態 | Memory / Event / Reflection | Self、Concern、Relationship、EmotionEpisode | ConcernLifecycle、Reflection、Runtime |
| Event / 会話 | 受信Event、Conversation | Event、Goal、histories | Runtime、Conversation Goal Composer |
| G1/G2 | 現在Event、前回予測、前回Action、Memory候補 | predictions、predictionEvaluations、investigation | PredictionLoop / G1G2 Model |
| G3 | Event、Concern、investigation、予測評価、解釈、前回Action | findings、hypotheses、evaluations | G3 Agent |
| PredictionContext | G1/G2、G3 | Selector用の予測・不確実性Context | Context Loader / Runtime |
| Desire Selector | Event、Concern、Goal、histories、Self、Relationship、EmotionEpisode、PredictionContext | Desire、DesirePolicy、expressionPolicy | Desire Selector |
| Agent Core | Event、Desire、DesirePolicy、expressionPolicy、Goal、histories、Self、制約、Tool | Action、EmotionAssessment | Agent Core |
| 経験更新 | Action、EmotionAssessment、Event、Desire | Memory、Relationship、Concern review | Experience Integration |
| 長期更新 | 複数経験、Memory | Self、Concern、Relationship | ConcernLifecycle / Reflection |

## 3. 予測レイヤーの接続

```mermaid
flowchart LR
  E["Event"] --> G12["G1/G2"]
  Prev["前回Prediction<br/>前回Action"] --> G12
  Mem["Memory候補"] --> G12
  G12 --> Pred["predictions / evaluations"]
  G12 --> Inv["investigation<br/>reason / uncertainty / importance<br/>goalRelevance / target"]
  Inv --> G3["G3"]
  Pred --> PC["PredictionContext"]
  G3 --> Out["findings / hypotheses / evaluations"]
  Out --> PC
  PC --> DS["Desire Selector"]
  DS --> D["Desire / Policy / expressionPolicy"]
  D --> AC["Agent Core"]
```

### 現在の接続

- G1/G2は応答前と応答後の両方で実行できる。
- 応答前G3は`beforeResponse`から同期実行し、G3 Taskへ`phase=pre-response`で保存する。
- 応答後G3は`prediction-g3-result` Eventとして通常Loopへ戻す。
- G3結果後のG1/G2は継続するが、追加G3は再起動しない。
- PredictionContextはDesire Selectorへ渡し、Agent Coreへは渡さない。

## 4. DesireからAgent Coreへの接続

```mermaid
flowchart TB
  C["Concern<br/>focus / motiveKinds"] --> DS["Desire Selector"]
  G["Conversation Goal"] --> DS
  H["histories"] --> DS
  S["Self / Commitments"] --> DS
  R["Relationship"] --> DS
  E["EmotionEpisode"] --> DS
  P["PredictionContext"] --> DS
  DS --> D["Desire<br/>focus / intention"]
  DS --> DP["DesirePolicy"]
  DS --> EP["expressionPolicy"]
  D --> AC["Agent Core"]
  DP --> AC
  EP --> AC
  E["Event"] --> AC
  G --> AC
  H --> AC
  S --> AC
```

### Agent Coreが再決定しないもの

```text
Concern
Conversation Goal
Desire
DesirePolicy
expressionPolicy
PredictionContext
```

Agent Coreは最終出力装置として、決定済みのDesire/Policyと現在Eventから、
Tool利用、respond、EmotionAssessmentを決める。

感情と社会性の判断はDesire SelectorがDesirePolicyとexpressionPolicyへ組み込む。
Agent Coreはその方針を再評価せず、実行可能な範囲でActionと本文を具体化する。

Agent Coreが必要とするConcern情報は`concern_get`で取得する。

## 5. Actionとフィードバック

```mermaid
flowchart LR
  AC["Agent Core"] --> A["Action"]
  AC --> F["EmotionAssessment"]
  A --> Delivery["Outbox / 配送"]
  A --> EI["Experience Integration"]
  F --> EI
  F --> Emotion["EmotionEpisode更新"]
  EI --> Mem["Memory / Relationship"]
  EI --> Review["Concern review"]
  Review --> CL["ConcernLifecycle"]
  CL --> C["Concern create / update / deactivate"]
  EI --> Reflection["Reflection候補"]
  Reflection --> Self["Self / Concern / Relationship"]
```

### Actionの種類

```text
respond:
  通常の外部発話

no-external-action:
  prediction-g3-resultで
  訂正・問い・仮説・感情・確認要求がない場合
```

### EmotionAssessmentの利用先

```text
EmotionAssessment
  → EmotionEpisodeの更新
  → Experience Integration
  → Concern review
```

EmotionAssessmentは今回のDesireを直接決めない。今回のActionにも使わない。

## 6. 現在の重要な紐づき

| 出力 | 利用先 | 備考 |
|---|---|---|
| Concern.focus / motiveKinds | Desire Selector | Agent Coreへは直接渡さない |
| Conversation Goal | Desire Selector / Agent Core | reply chainの範囲 |
| histories | Desire Selector / Agent Core | 現在Eventを優先 |
| G1/G2 predictions | PredictionContext | Selector用 |
| G1/G2 investigation | G3起動 | reasonと対象 |
| G3 findings/hypotheses/evaluations | PredictionContext | Selector用 |
| Desire / DesirePolicy | Agent Core | 決定済み入力 |
| expressionPolicy | Agent Core | Desire Selectorが感情と社会性から決める語調・強さを反映 |
| Action | 配送 / Experience Integration | respond/no-external |
| EmotionAssessment | EmotionEpisode / EI / Concern review | 今回のDesireの直接入力ではない |
| currentDesire | Concern review / create | Experience Integration経由 |

## 7. 現在の注意点

- 応答前G3はTaskとして保存するが、`prediction-g3-result` Eventは出さない。
- G3結果後のG1/G2から追加G3を起動しないことで、G3の循環を防いでいる。
- `reconsideration.stale`は`RECONSIDERATION_STALE_MS`で設定する。
- G3結果の前回応答への返信先は`conversation_messages.externalMessageId`から解決する。
- 明示的なMemory更新Actionは持たず、Experience Integrationが更新を担当する。
- `predictionContext.g3Summary`とG3結果Eventのpayloadは、原本とSelector向け射影の関係にある。

## 8. レイヤーを確認するときの観点

```text
1. 上位レイヤーの出力が、下位レイヤーの入力に存在するか
2. 下位レイヤーが上位出力を再決定していないか
3. 入力にあるが判断に使われていないものはないか
4. 出力しているが下流で使われていないものはないか
5. 同じ情報を異なるレイヤーで重複判断していないか
6. 長期状態へのフィードバック経路が閉じているか
```
