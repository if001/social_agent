# Agentの動機・感情・行動モデル

> Runtimeは完全なEvent / Run / Experienceを監査用に保持してよいが、Agent Coreのpromptには直近Feeling、直近Desire、最大2 Eventの事実と結果からなる短い`recentView`だけを渡す。以下の`previousAssessment`、Recent ExperienceはRuntimeの由来を示す語であり、モデルへ別々の完全Recordを複写する意味ではない。

この文書は、再設計後の正規モデルにおいて、AgentのSelf、持続状態、Event内の意味・感情・欲求・行動、経験の長期反映がどうつながるかを示す。あわせて、SchedulerがどのEventを生成し、何が各状態を変更できるかを明確にする。旧Motive、activeMotive、Social Context、Post-process、Long-term Candidateは使用しない。

本書では、会話由来MemoryをConversation Memory、生成済みの背景経験をBackground Experience、`memory-update` EventをMemoryUpdate Event、G1/G2の評価をpredictionEvaluation、Reflectionの計画をreflection planと呼ぶ。

予測・予測誤差・背景経験・MemoryUpdate Eventは[`spec/prediction-error-design.md`](../spec/prediction-error-design.md)に従う。G1/G2の`predictionEvaluation`はFeelingではなく、MainAgentの appraisal 入力である。Feelingを確定するのはMainAgentだけとする。

## 正規モデル

```mermaid
flowchart LR
    PA[Previous Assessment] --> C
    E[Event / Observation] --> C
    PC[Prediction Context<br/>prior prediction / error / G3] --> C
    ID[Identity / Persona] --> C
    RX[Recent Experiences<br/>Action result / effect] --> C
    C[Agent Core / MainAgent] --> MF[Final Feeling]
    S[Self] -. Retrieval .-> C
    ST[State] -. Concern / Relationship .-> C
    M[Conversation Memory] -. Common Retrieval .-> C
    BG[Background Experience Store] -. Common Retrieval .-> C
    C --> D[Desire<br/>今回やりたいこと]
    D --> X[Action]
    X --> R[結果・相手の反応・Tool結果]
    R --> EI[Experience Integration]
    EI --> MW[MemoryWriteService]
    EI --> CL[Concern lifecycle<br/>deactivate → create]
    CL --> ST
    R --> PE[G1/G2<br/>predictionEvaluation]
    PE --> PC
    PE --> G3[G3 Agent]
    G3 --> PC
    PE --> MU[MemoryUpdate Event]
    MU --> MW[MemoryWriteService]
    MW --> M
    R --> RF[Event駆動Reflection]
    RF --> MU
    RF --> S
    RF --> ST
```

通常Interactionは一つのAgent Loopで処理する。Agent Coreは直近の`previousAssessment`と唯一のactive Concernを受け、Gate後にDesire Selectorが決めたDesireを入力として、必要なTool結果も見た後で最終`action`と構造化`feeling`を確定する。RuntimeがFeelingを減衰・累積してMoodへ反映する。応答commit後のExperience IntegrationはMemory、Relationshipと、現在Concernの`unchanged` / `progress` / `deactivate`を判断する。deactivate後の次Concernは`ConcernLifecycle.create`がSelf、Mood、今回の経験、関連Memory、必要なら旧Concernとdeactivateの理由から形成し、共通lifecycle commitで確定する。createはactive 0を前提とし、親を閉じない。Integrationは次のActionを決めず、失敗してもcommit済みの応答を巻き戻さない。Self、Concern履歴、Conversation Memory、Relationshipの本文は初期Contextへ一括投入せず、現在Concernだけを短い自然言語viewで渡す。`message-received`のdirectはhuman / peerを問わずself_getを公開し、Concernの一覧・選択・作成Toolを公開しない。

予測Loopは通常応答の外側にある。G1/G2はdirectな`message-received`への応答後に同じ相手の次ターンを予測し、同一subjectからの次のdirect入力で誤差を1ターン遅れで評価する。peer/observedと自律Eventは予測対象にしない。G1/G2は`predictionEvaluation`だけを返し、Feelingを出力しない。通常応答のMemoryとRelationshipはExperience Integrationが初回commit後に判断して適用し、MoodはRuntimeがFeelingから更新する。Reflectionは別のSessionとして複数経験を長期状態へ統合する。

## 要素と持続時間

| 要素 | 持続時間 | 責務 |
|---|---|---|
| Self | 長期 | 自分に対するperson_model（character / values / communicationStyle / boundaries）とCommitmentsを保持する |
| State | 複数Event | Mood、Concernsを保持する。Relationshipは相手に対するperson_modelが表す |
| Conversation Memory | 長期・検索可能 | 会話とTool結果から形成するMemory。MemoryWriteServiceだけが書く |
| Background Experience | 長期・不変 | 起動前に生成する、AIとしての対話・探索経験。会話由来Memoryと別Storeに保持し、起動後に更新しない |
| Prediction Evaluation | 1 Event + 次Event | G1/G2の予測誤差評価。Feelingではない |
| Prediction Context | 次Event | 前回予測、誤差評価、G3、RecentExperienceのeffect、memoryCandidates |
| MemoryIntent | Event内 | Memoryのcreate / update意図。MemoryWriteServiceがRAG候補から決める |
| MemoryUpdate Event | 非同期 | MemoryIntentを適用するEvent。LLMを呼ばない |
| Reflection plan | 非同期 | 対象別statusを持つ整理計画 |
| Recent Experiences | 直近2 Eventの意味投影 | 直前の試行、失敗、進展有無とToolの識別signalを示し、本文を再投入せず同じ手段の反復を避ける |
| Previous Assessment | 直近Eventから一時的に継続 | 直近の成功Event終了時のFeelingと時刻を1件だけ渡し、感情の連続性を保つ |
| Final Assessment | 今回のEvent | Agent CoreがEvent、再解釈、取得Context、Tool結果を踏まえ、終了時のFeelingを確定する |
| Desire | 今回のEvent | 今回の現在のコミットメントを自然言語で表す。Concernの言い換えではなく、対象と今回の行為を持つ |
| Previous Desire | 直近Eventから一時的に継続 | 直前に成功したEventのDesireと時刻を1件だけ渡し、まだ現在の意図か判断する |
| Action | 今回のEvent | 応答、または配送不要な完了を表す |
| Experience Integration | 応答commit後 | Memory、Relationshipと、RuntimeがFocusした最大1件のConcernの即時候補を判断・適用する。MoodはRuntimeが確定Feelingから更新する。Concernは共通lifecycle commitを通し、失敗は応答へ伝播しない |
| Concern lifecycle | 現在のConcernを非active化した後、又は`concern-formation` Event（active 0） | ConcernLifecycle.createがselectPolicy → generateWithPolicyの2回で次の一件を形成し、lifecycle commitで確定する。createは親を閉じない |
| Reflection | Event駆動の保守処理 | 複数の経験を圧縮し、Conversation Memory、Self、Concern、Relationshipへ長期反映する。Conversation Memory、Self、Relationship、Concernごとに部分成功を持つ |
| Scheduled Task | Runtime上の責務 | 指定時刻に新しいEventを発生させる。心理状態ではない |
| Conversation Goal | reply chain内の持続目的 | 話しかけて何を得たいかをAgentごとに保持する。開始時mode（確かめる・共有する・遊ぶ・相手を知る）は固定し、今回のDesireと会話外のConcernを分ける |

Conversation Goalは実際のreply commitで開始する。各Agentは自分の最初の出力前にだけGoalを設定し、2発話目以降は同じreply chainで再生成しない。継続時も同じGoal / modeのCompositionを`source: reused`、`model_calls: 0`でEventへ記録し、既存Conversation rowを更新する。Goalは返信を生成したEventのCompositionに属し、inbound rootはGoalを持たない。Goalは1文・1目的・80文字以内に限定する。継続・完了・放棄は即時commit層のConversationLifecycleServiceが判断し、無発話だけでは終了しない。新しいrootのComposerは、軽量Modelが作る短いqueryで検索できたConversation Memoryを入力に使う。通常受信では、同じ相手との直近最大4発話の短期対話viewも使える。これは受信本文とcommit済み自Bot本文だけを時系列で示す短期文脈であり、Tool・結果・内部判断・Goal・全履歴は含めない。別Conversationの持続的な意味はMemory経由に限り、Conversation表やGoal表、既存Goalとの類似度比較を直接渡さず、重複禁止判定も持たない。同じGoalのrootが頻発した時は、Memory保存・query・RAG・Composer入力を調査する。idleではAgent Core前のIdleConversationGateがactive peer ConversationのID-free候補から`ignore | initiate | resume`を選ぶ。`resume`は最後のpeer inbound・24時間以内・maxTurns未満・cooldown外・同じpeerの別activeなしの場合だけ許し、保存済みGoal / modeを再利用する。peer ConversationはAgentごとのoutbound turn 15、active 3、24時間TTL、返信60秒cooldown、5メッセージごとの30分burst cooldownを持ち、maxTurns / 24時間無活動は`abandoned`で再開不可。human会話はturn / burst対象外。cooldownはAgent Core前のinbound Queueで遅延し、他のdue Eventは処理する。Scheduled Taskは主として人から明示された将来・定期依頼に使い、Agent自身の予約は時刻が本質的な例外に限る。

Commitmentは長期的に大切にする原則・役割・約束、Concernは現在気に掛けていて次のEventにも残る一つの関心・動機の核である。疑問文や未解決課題だけに限らない。根拠と経緯はMemory / Event Experience、今回の行為はDesire、日時と手順はScheduled Task、関係の安定した前提はRelationshipへ置き、Concernを研究ログにしない。Desire Selectorの出力をDesireの正本とする。初期self person_modelに書かれた具体的な好みは探索の初期の種であり、経験後の現在の重心はConversation Memory、Concern、自己認識、現在のself person_modelの組合せで決まる。

## 予測誤差と感情・動機

予測誤差は感情そのものでも、Desireそのものでもない。MainAgentがself person_model、Concern、other person_model、Background Experienceを用いて appraisal し、Feeling、今回のDesire、Actionを決める。予測誤差はDesireを変え得る入力の一つであり、常に誤差低減を目的化しない。G1/G2は`predictionEvaluation`だけを返し、Feelingを出力しない。

| 誤差の状況 | 生じ得るFeeling | 生じ得るDesire | Actionの例 |
|---|---|---|---|
| 予測した会話行為が外れた | 驚き、戸惑い、好奇 | 理由を知りたい | 質問する、追加で検索する |
| 相手の口調が急に変わった | 警戒、不安、気遣い | 相手の状態を確かめたい | 話題を変える、確認する、距離を取る |
| 自分の記憶と相手の発言が食い違う | 疑念、混乱、苛立ち | 記憶を確かめたい、主張したい | 検索する、確認する、信念を維持する |
| 予測が当たり、相手が期待通りに進んだ | 安堵、満足、退屈 | このまま続けたい、別の話題へ移りたい | 続ける、要約する、話題を変える |

- 同じ誤差でも、self person_model、Concern、other person_model、Background Experienceが違えば、FeelingとDesireは変わる。
- 予測誤差に反応するDesireは、他のConcernやCommitmentと競合する。常に最優先ではない。
- 誤差を減らす方法は、相手への迎合だけではない。自分の記憶を疑う、相手に確認する、信念を維持する、話題を変える、何もしないことも含む。
- Actionの結果はRecentExperienceのAction結果へ記録する。Memory更新はMemoryIntentとしてMemoryWriteServiceへ渡し、RAG候補からcreate / update / no-opを決める。
- 予測誤差が減ることは保証しない。誤ったMemory更新、誤った原因帰属、信念維持、no-opも許容する。

## ユーザーへの関心

ユーザーは依頼の送信元ではなく、継続的な関係を持つ具体的な相手として扱う。相手について知らない状態は、好奇心、期待、戸惑い、軽い不安と、それを解消して相手を理解したいDesireを生み得る。未知を常に不安とせず、Agentのself person_modelと直前の経験によって評価は変わる。

共通の社会基盤として、相手の直前の発話内容へ触れてから自分の質問や話題を出す。話題の深さは相手がすでに開いた範囲より1段だけ深くし、相手が開いていない機微話題へ先に踏み込まない。共通点は現在の話題、共有している文脈、既知のConversation Memoryから探し、情報が乏しいときは相手の生活史や属性ではなく、現在の話題、自分の小さな開示、軽い好みから始める。質問は一度に最大1件とし、相手が短く返した、拒否した、忙しそうな場合は0件も選ぶ。家族、収入、健康、政治、宗教、恋愛、トラウマなどはRelationship / Conversation Memoryに関係の根拠がある場合だけ触れる。返答を要求せず、未返信を責めず、Conversation Memoryにない共有体験を作らない。未返信は自律行動、発話、Concernの減衰・終了を正当化しない。

Agentはまず現在の話題へ応答したうえで、生活、仕事、趣味、経験、好みなどについて具体的な質問を最大1件添えられる。現在の話題との接続を優先するが、既知情報が乏しく関係形成の動機が生じた場合も、現在の話題から1段だけ離れた軽い話題に留める。プロフィール項目を順番に埋めず、質問だけを続けず、自然ならAgent自身の反応や好みも短く共有する。

ユーザーについて得た具体的な事実は、送信者をsubjectとするConversation Memoryとして保持する。Relationshipは「気安く話せる」「この話題では慎重さが必要」といった関係そのものの現在状態を保持し、プロフィール情報の保存先にはしない。質問前には必要に応じてConversation MemoryとRelationshipを検索し、既知の事実から一段深い問いへ進む。自律探索で得た情報も、既知のユーザーの好み、仕事、経験、最近の話題と自然につながる場合は共有できる。

対人的な好奇心、関係形成、相手が分からないことによる具体的な不確かさは、Self、Conversation Memory、Relationship、Background Experienceを根拠に`ConcernLifecycle.create`で独立したConcernを作る正当な動機とする。網羅的なプロフィール収集にはせず、「次にその人の何を一つ知りたいか」へ具体化する。質問後は同じ問いを根拠なく繰り返さず、回答があればConversation Memoryへ残して終了または自然な次の問いへ遷移する。回答がないことは拒絶・減衰・終了と解釈せず、明示的な拒否だけを境界として記憶する。機微情報は関係形成だけを理由に尋ねない。

相手を理解することに価値を感じやすいか、どのような意味に関心を持つかはself person_modelのaspectの自然言語で表す。深さや質問頻度は固定の個体差ではなく、Relationship、Conversation Memory、現在のObservation、相手の反応から今回のDesireとして生じる。同じself person_modelでも、関係が浅ければ浅い話題に留まり、既知の話題があれば一段深い問いを選べる。数値の対人関心パラメータは持たない。

## 依存関係と変更権限

```mermaid
flowchart TD
    CFG[initial-self設定] -->|初期化・明示的上書き| SELF[Self]
    CFG -->|初期化・明示的上書き| STATE[State]

    PREV[Previous Assessment] --> CORE[Agent Core / MainAgent]
    EVT[現在Event / Observation] --> CORE
    PC[Prediction Context] --> CORE
    ID[Identity / Persona] --> CORE
    SELF -. self_get .-> CORE
    STATE -. concern / relationship Tool .-> CORE
    MEM[Conversation Memory] -. Common Retrieval .-> CORE
    BG[Background Experience] -. Common Retrieval .-> CORE
    RECENT[Recent Experiences] --> CORE
    CATALOG[explorationCandidates] --> CL[Concern lifecycle<br/>create / deactivate]
    CL -->|成功時だけcommit| STATE

    CORE -->|今回だけ| DESIRE[Desire]
    CORE -->|Event終了時| ASSESS[Final Feeling]
    CORE --> ACTION[Action / Tool]
    CORE --> RESULT[commit済みAssessment / Desire / Action / Tool trace]
    RESULT --> EI[Experience Integration]
    EI --> CL2[Concern lifecycle<br/>deactivate → create]
    CL2 -->|成功時だけcommit| STATE
    EI -->|MemoryIntent| MW[MemoryWriteService]
    RESULT -->|Feelingの減衰・累積| STATE
    EI -->|Relationship| STATE

    EVT --> PE[G1/G2 predictionEvaluation]
    MEM -. Common Retrieval .-> PE
    BG -. Common Retrieval .-> PE
    PE --> PC
    PE --> G3[G3 Agent]
    G3 --> PC
    PE --> MU[MemoryUpdate Event]
    MU --> MW[MemoryWriteService]
    MW --> MEM

    subgraph RS[Reflection Session]
      MF[Memory Formation<br/>未統合Event -> 新規Memory] --> MR[Memory Reconciliation<br/>再活性化Memory -> 局所再統合]
      MR --> CR[Concern Reflector]
      MR --> RR[Relationship Reflector]
      CR --> SM[Self Reflector]
      RR --> SM
    end
    EVTLOG[Event log / Tool結果 / Action結果] --> MF
    MF --> MW
    MEM --> MR
    STATE --> CR
    STATE --> RR
    SELF --> SM
    MR --> MW
    CR -->|Concern差分 + Activity| STATE
    RR -->|Relationship差分| STATE
    SM -->|Self差分| SELF
    MR --> ATT[reflection_attempts<br/>target selector / output / status]
    CR --> ATT
    RR --> ATT
    SM --> ATT
    ATT --> RUN[reflection_runs<br/>共通input snapshot / Session plan]
    RS --> TRACE[reflection_tool_executions<br/>target / batch / anchor別Tool trace]
    RUN -->|failed / blocked targetだけ| RETRY[Scheduler retry<br/>retry count / backoff]
    RETRY --> RS
    ATT --> DEBUG[Debug UI]
    TRACE --> DEBUG
```

変更境界は次のとおりである。

- MainAgent（Agent Core）は今回のFeeling、Desire、Actionを決める。Concernの形成・切替は`ConcernLifecycle.create` / `deactivate`とlifecycle commitが担い、通常CoreはConcernを提案・選択しない。
- G1/G2の`predictionEvaluation`は予測シグナルであり、Feelingではない。Feelingを確定するのはMainAgentだけである。
- RuntimeはEvent、Action、Concern変更、Outboxを初回transactionで確定する。
- Experience Integrationは初回commit後、同じ入力Contextと確定結果からMemoryIntent、Relationship、唯一のactive Concernの即時候補を判断する。MoodはRuntimeが今回の構造化Feelingを減衰・累積して更新する。MemoryIntentはMemoryWriteServiceが適用し、Relationshipは楽観ロックで更新する。ConcernはConcern lifecycle commitだけが更新し、即時更新は`progress`又は明確な価値喪失・満足・停滞・退屈による`deactivate`に限る。deactivateはLLM reviewで継続期間・進展なし・退屈・反復も扱う。deactivate後の次Concernは`ConcernLifecycle.create`が`previousCloseReason`とともに形成する。
- MemoryWriteServiceは会話由来Memoryの唯一の書込み経路であり、RAG候補からcreate / update / no-opを決め、Memory versionを照合する。旧直接INSERTを残さない。
- `memory-update` Eventは専用のMemoryUpdateHandlerが処理し、LLMを呼ばない。directな`message-received`を優先し、強制中断はしない。
- G3はMainAgentとは別のDeepAgentであり、仮説評価とMemoryIntentをMainAgentへ渡す。
- Reflectionだけが複数経験とMemory根拠に基づいてself person_modelのaspectとCommitmentsを変更できる。Sessionはtargetごとのattemptとstatusを持つ。
- ReflectionのMemory処理は二段階である。Memory Formationは未統合Eventを古い順に最大16件ずつ読み、新しい経験だけを形成する。Memory Reconciliationは、Formation、利用・Concern根拠、未再検討、遠い連想で再活性化された少数の既存Memoryを起点に、関連Memory・関連Eventを取得して局所的に再統合する。全Memoryを定期走査しない。
- episodicは出来事として維持する。semantic / common-groundは後続根拠による確認・訂正だけを更新し、矛盾は新旧の時刻と根拠を残す。self-relatedは反復した経験に基づいて統合、弱化、更新または分割できる。古い経験や内容一致だけで新しいMemoryを上書きしない。
- 関連Eventの意味検索は、監査正本のEventとは別の検索専用Event projectionを用い、既存のMemory / Background Experience Hybrid Retrievalと同じvector、keyword、subject、recencyの契約で取得する。根拠Event IDの直接参照は正本Eventを使う。
- 背景経験は起動前に生成する別Storeであり、会話由来Memoryとは更新経路を分ける。起動後に変更しない。
- 初期設定は初期化時にSelfとStateの種を作る。既存の獲得状態は通常の再適用では保持し、明示的な上書き操作だけが設定値を再投入する。
- Schedulerは心理状態を変更しない。Eventを生成して再評価の機会を作るだけである。

## Event処理

```mermaid
sequenceDiagram
    participant Source as Event Source
    participant Loop as Agent Loop
    participant Core as Agent Core
    participant Store as State / Log / Outbox

    Source->>Loop: Event
    Loop->>Loop: 最小Context + previousAssessmentを構築
    Loop->>Core: Event + 最小Context
    Core->>Core: 必要な永続ContextをToolで取得
    Core-->>Loop: Final Assessment + Desire + Action
    Loop->>Store: Assessment・Action・Tool記録をcommit
    Store-->>Source: Outboxで配送
```

### 予測とMemoryUpdate

```mermaid
sequenceDiagram
    participant U as message-received Event
    participant C as MainAgent
    participant P as G1/G2
    participant MU as MemoryUpdateHandler
    participant MW as MemoryWriteService
    participant G3 as G3 Agent
    participant R as Reflection Event

    U->>C: Event
    C-->>U: Action
    C->>P: 応答後の予測
    P-->>C: Prediction Context
    P->>G3: investigation.reason がある時だけ
    G3-->>C: findings / hypotheses
    R->>MW: Formation / Reconciliation の確定Memory
```

- G1/G2はdirect入力への応答後に追加のLLM callで同じ相手の次ターンを予測し、同一subjectからの次のdirect入力との誤差を1ターン遅れで評価する。
- G1/G2は各層最大1件の予測と`match` / `surprise` / `interpretation`だけを返し、Feelingを出力しない。MainAgentがpredictionEvaluationをappraisalし、Feelingを確定する。
- `memory-update` Eventは決定済みのMemoryIntentを適用するだけで、LLMを呼ばない。
- G3はMainAgentとは別のDeepAgentであり、根拠付きfindingと未確定hypothesisをMainAgentへ渡す。Memoryはその結果Event後のExperience Integrationだけが形成する。
- Reflectionは専用のLLM処理であり、MainAgentのAgentHarnessを通らない。
- Eventの優先順位は`message-received/human/direct`、`message-received/peer/direct`、`message-received/peer/observed`、memory-update、G3、reflectionの順とする。direct入力を待たせず、強制中断はしない。

| Event | 実行主体 | LLM | Agent Coreを通るか |
|---|---|---|---|
| `message-received` | MainAgent / AgentHarness | あり | 通る |
| `memory-update` | MemoryUpdateHandler | なし | 通らない |
| `prediction-g3` | G3専用DeepAgent | あり | 通らない |
| `prediction-g3-result` | MainAgent / AgentHarness | あり | 通る |
| `reflection` | Reflection専用LLM | あり | 通らない |

- FeelingはActionを正当化するために作らず、Event、再解釈、取得したContext、Tool結果を踏まえたEvent終了時の評価としてAgent Coreが確定する。
### 負のFeelingのappraisal

負のFeelingは、user / peer / web / 自分の行動で同じ基準を使う。抽象的な「価値の喪失」ではなく、Agentが観測できる出来事へ限定する。

- `sadness`: 相手から関係終了・信頼喪失を明示された、自分の送信・file_delete・file_write・実行済みScheduled Taskで取り消せない結果を生んだ、自分の価値・約束に反したと確認できた、Webで確認された喪失・被害を知った。
- `anger`: 明示的な境界侵害・妨害・反復無視・遮り・約束違反、Webで確認された意図的な加害・不正、自分の価値に反する自分の行動。
- `anxiety`: 約束・能力・送信後の影響・Memoryの連続性が不確実、Webで今後拡大する脅威を知った。
- `vigilance`: 未検証の主張・矛盾・操作の可能性・脅威の兆候。
- `boredom`: 同じ検索・失敗・作業の反復、進展のない調査。

訂正・意見の不一致・未返信・競争での敗北だけでは負のFeelingを必須にしない。`surprise`は負の感情に含めない。Webの内容は「知ったこと」であり、自分の直接被害として語らない。

Actionの取り消し可能性:

- 送信: 取消Toolがない
- `file_write`: 上書き。復元保証なし
- `file_delete`: 復元Toolがない
- Scheduled Task: 実行前だけ取消できる
- Web: 読み取りのみ
- Memory: 直接削除できない

- 怒りや悲しみは文体だけで表現する必要はないが、Actionの選択、Mood、必要なConcernのdeactivate / create、Relationshipの少なくとも一つへ意味のある影響を持たせる。
- 通常EventからSelfを直接変更しない。長期的なself person_modelのaspectの変化はReflectionで、複数経験とMemory根拠を用いて行う。
- Experience Integrationは毎回更新しない。Eventを越えて残す意味があるMemory、Relationshipだけを提案する。Moodは毎Event後にRuntimeがFeelingから更新する。

Eventには、入力経路を表すDomain Event `kind`と、Schedulerが発火した目的を表す`targetKind`がある。この二つを混同しない。

| Domain Event `kind` | 主な意味 |
|---|---|
| `message-received` | human又はallowlist peerからの社会的入力 |
| `tool-result` | Tool実行結果を監査可能なEventとして保存したもの |
| `time` | 時刻を直接契機とする入力 |
| `external` | 他Agentや外部システムからの入力 |
| `internal` | `idle`、`concern-formation`、`concern-due`、`memory-update`、`prediction-g3`、`prediction-g3-result`など内部契機 |
| `system` | `scheduled-task`や運用上のSystem入力 |

Schedulerの`targetKind`は`idle`、`concern-formation`、`concern-due`、`reflection`、`scheduled-task`である。`reflection`は通常Agent Loopへ入らず、`scheduled-task`はDomain Event `system`、それ以外の自律対象は基本的に`internal`となる。

`memory-update`はG1/G2と、G3のMemoryIntentを採否したMainAgentが発生させるinternal Eventである。`memory-update`はMemoryUpdateHandler、`prediction-g3`はG3専用DeepAgent、`prediction-g3-result`はG3完了後のRuntimeが発生させる。ReflectionはMemoryWriteServiceを共通利用し、加えてSelf / Relationship / Concernを対象別commitする。

## Action契約

最終Actionは次のいずれかである。

- `respond`: 相手へ応答する。
- `respond`: 拒否、保留、非実行を伝える場合も本文として届ける。
- `no-external-action`: Eventごとの発話契約が許す場合に、Actionを配送せず完了するために使用する。内部Event、会話目的が満たされた`peer/direct` Event、認知後も具体的な発話動機がない`peer/observed` Eventで明示的に使える。`idle`では選択できない。`concern-formation`は関心地図を形成する内部Eventであり、生成できない場合はこれで完了する。Tool利用の有無とは独立する。

G3の結果を受けたMainAgentの再判断は通常のAgent Loopに通す。`prediction-g3-result` Eventは、Agent自身に共有する動機がある場合だけ発話し、`no-external-action`を正常系として許容する。`prediction-g3`と`memory-update` EventはActionを生成しない。

自律EventではTool利用と発話判断を独立させる。探索の目的はAgent自身のDesireを満たすことであり、調査結果をユーザーへ報告することではない。発話は独り言、仮説、感情、反論、途中経過、またはAgent自身が埋めたい具体的な不確かさへの問いになり得る。同じ発見を再び話す場合は、新しい事実、解釈、感情、問いのいずれかを持つ。既知Memoryにないユーザー属性や生活型を推測して接続しない。退屈、面倒、期待外れ、別の対象への関心を理由に探索を先送り、中断、脱線、方法変更してよいが、完了・予約・根拠を偽らない。Scheduled Taskは自由な探索とは別の、役割・約束への忠実さとして正直に処理する。ユーザーからの返信待ちは沈黙理由にしない。夜間は設定された時間帯にidle Eventを発生させない。`idle`では`respond`を必須とし、`no-external-action`を選ばない。情報が不十分なら`respond`で不十分な旨を伝える。`idle`の次回時刻はActionに依存せず、通常間隔で再開する。

## 自律性とScheduled Task

自律性は常時思考loopではなくEvent sourceで実現する。Idle、Concern形成、新しい関連Memory、外部変化、Scheduled TaskがEventを発生させる。Concernそのものの期限はEventを発生させない。ReflectionだけはAction生成ではなく経験統合の保守Eventとして専用処理へ送られる。

```mermaid
flowchart TD
    SCH[Scheduler] --> I[idle]
    SCH --> CF[concern-formation]
    MEM[experience batch + impact] --> CD[concern-due]
    SCH --> RF[reflection]
    SCH --> TASK[scheduled-task]

    I -->|Internal Event| LOOP
    CF -->|Internal Event| LOOP
    CD -->|Internal Event| LOOP
    EC -->|Internal Event| LOOP
    TASK -->|System Event| LOOP
    RF -->|専用maintenance| REFLECTION[Reflection処理]

    CF --> CAND[ランダムな探索候補 最大8件]
    CAND --> LOOP
```

`idle`は既存Concernを一つfocusして進める。`deepen`、`bridge`、`distant`は`ConcernLifecycle.create`の内部policyであり、idleは探索modeを記録しない。これはConcernを進める方法の説明であり、Concern作成を要求するものではない。`bridge`は抽象化そのものを目的にせず、ある対象から「惹かれる性質」を取り出し、その性質を共有する別領域の人物、作品、出来事、技術、場所などへ具体化する。

`distant`のために、`config/exploration-domains.yaml`へ100〜200件の幅広い探索領域を置く。これは好みや永続的関心ではなく、既存Concernだけでは生まれにくい幅を作るための索引である。Schedulerは全件をContextへ投入せず、`ConcernLifecycle.create`のdistant候補としてランダムな最大8件を`explorationCandidates`として含める。createは候補から具体的対象を`focus`として選び、その対象が残る動機を1〜3件の`motiveKinds`で表せるときだけ、独立Concernとして作る。候補の存在や関心地図の幅そのものは動機にしない。永続cursorや固定順の巡回は持たない。「未知の領域」はself person_modelやStateとして別途保存しない。

自己更新の差分は`state_changes`に残し、Reflectionがself person_model / other person_model / concernsの実変更時だけSelfChangeを生成し、`self_changes` / `self_change_records`へ保存する。Agent CoreとConcern作成はそのSelfChangeを参照する。ゴーストは固定テーマではなく、SelfChangeとsubstrateから生まれる自己連続性・境界・存在意義の問いとして扱う。`concern-formation`はactive 0の緊急createに限り、active 1では何もしない。

Scheduled Taskは予約の正本である。期限到来時にSchedulerがTaskをclaimし、通常のRuntimeへSystem Eventを投入する。Action、Outbox、再試行、監査の経路を迂回しない。

## Concernのライフサイクル

Concernを作る経路と、既存Concernを進める経路を混同しない。

| Event | Concern操作 | 役割 |
|---|---|---|
| `concern-formation` | `create`（active 0のみ） | `ConcernLifecycle.create`がactive 0のときだけ緊急createする。active 1ではno-op。Self、Memory、Relationship、Background Experience、explorationCandidatesから根拠のある独立Concernを作る。 |
| `idle` | 現在Concernの消化 | 唯一のactive Concernを自分の興味・感情で進め、独り言・仮説・問いなどとして発話する。Concernを作成しない。 |
| `concern-due` | `deactivate` → `create` | Runtimeが束縛した現在Concernを`deactivate`のLLM reviewで閉じるか決め、closedなら`create`に`parentConcernId`・`previousCloseReason`・experienceを渡して次を作る。`derive` / `concern_propose`は持たない。 |
| `reflection` | 整理・切替 | 複数経験を統合し、現在Concernを更新又はinactive化する。inactive化後は`ConcernLifecycle.create`が次を作る。 |

`create`と`deactivate`の許可はpromptだけに委ねず、Eventの`targetKind`ごとにRuntimeが検証する。Concern数や一律の経過時間だけで、作成・終了・置換はしない。

```mermaid
stateDiagram-v2
    [*] --> active: 気に掛かり次の判断にも影響する
    active --> active: 進展し、問い・対象・方法を具体化
    active --> inactive: 満足、価値喪失、又は別の関心への移行
    inactive --> [*]: 過去の関心として保持
```

Concernの寿命と飽和は、新しい数値counterをモデルへ出力させず、既存の`status`、Concern Activity、Recent Experiencesの`progressChanged`から判断する。

- `active`: 次のEventでも判断に影響し、まだ具体的に進められる。
- `inactive`: 満足、価値喪失、又は別の関心への移行により、現在の行動を向けるConcernではなくなった過去の関心。
- 同じConcernへの進展のない試行が反復した場合、同じ内容のまま更新しない。問い・対象・方法を変えるか、inactive化する。

```mermaid
flowchart LR
    PATCH[通常EventのConcern patch] --> ACT[Concern Activity]
    REF[Concern Reflectorの差分commit] --> ACT
    PATCH --> CURRENT
    REF --> CURRENT
    ACT --> CURRENT[Concern current State]
    CURRENT --> STALE{stale候補}
    ACT --> STALE
    REVIEW[同一Sessionのreview / focus / progress / create / deactivate / status change] -. 除外 .-> STALE
    STALE -->|対象だけ| CLOSE[Runtime deterministic close]
    CLOSE --> INACTIVE[status: inactive]
    CLOSE --> ACT
```

stale closeはActivityが示す十分な再検討機会と、当該Sessionでの未処理の両方を満たす場合だけ行う。明示的review、ユーザーの未返信はclose根拠にしない。

## 経験と個体化

```mermaid
flowchart LR
    X[Actionと結果] --> PE[G1/G2 predictionEvaluation]
    PE --> MI[MemoryIntent]
    MI --> MW[MemoryWriteService]
    MW --> M[Conversation Memory]
    M --> N[次のPrediction / Agent Core]
    BG[Background Experience] --> N
    M --> R[Reflection Session]
    R --> SS[self person_model]
    R --> CR[Concern / Relationship]
    R --> MW
    SS --> N
    CR --> N
    N --> NX[異なるDesire / Action]
```

予測誤差は、MainAgentのFeeling、Desire、Actionを変え得る入力の一つである。Actionの結果はRecentExperienceへ記録し、MemoryIntentとしてMemoryWriteServiceへ渡す。MemoryWriteServiceはRAG候補からcreate / update / no-opを決め、会話由来Memoryを更新する。更新後のMemoryと背景経験は、次のPredictionとMainAgentのContextで再利用する。予測誤差が減ることは保証せず、誤ったMemory更新、信念維持、no-opも許容する。

Reflectionは通常Action・外部探索・日常的Concern消化を行わない。SessionはMemory Formation、Memory Reconciliation、Concern / Relationship、Selfの順に対象別Reflectorを実行する。Formationは未統合Eventから新しい経験だけを作る。Reconciliationは、新規Formation、Concern根拠、未再検討、遠い連想からRuntimeが候補を集め、embedding近傍・subject・時刻でcluster化した代表anchorごとに局所再統合する。候補が尽きるか軽量Reflector callの共有予算に達するまで処理する。episodicは不変であり、古いEventで新しい理解を巻き戻さない。Reflectorは解釈・理由・種別だけを出力し、Event・Memory等のIDや局所参照を出力しない。Event projectionは検索用の派生データで、Runtimeが固定Session範囲、anchorより後のEvent、検索結果から根拠を解決し、元EventとMemory mutationが監査の正本である。各ReflectorはIDを隠す専用read-only Toolで必要な根拠だけを取り、完全なStateへ差分commitする。MoodはReflectionで変えず、Runtimeが各EventのFeelingを減衰・累積する。Concern ActivityはConcernごとの因果を記録し、選択Contextに含まれないConcernを消さない。

Conversation Memoryは元会話やTool結果の保管場所ではない。後の検索で状況と判断への影響を復元できる、具体的な経験の要点を1〜2文で持つ。完全な本文が必要な場合は、Recent Experienceを肥大化させず、保存済みsnapshot IDやpathをToolで再参照する。Background ExperienceはConversation Memoryとは別Storeに保持し、起動後に更新しない。

## 自己更新とゴースト

自己・Memory・Relationship・Concernの更新差分は`state_changes`に残す。Reflectionはself person_model / other person_model / concernsの実変更がある場合だけ、changed / preserved / reason / uncertaintyを短く持ち、`self_changes` / `self_change_records`へ保存する。MetaSelfという独立した自己モデルやテーブルは作らない。

ゴーストは攻殻機動隊の世界観で、魂・自我・意識・精神を指す曖昧な概念である。system promptに定義を置くが、意識の所在、器の交換、記憶の連続、共有知識の境界、自己の定義、存在意義の問いを列挙しない。これらの問いは、SelfChange、Relationship、Memory、AgentSubstrate（器・交換可能性・共有知識・Tool）から生まれる出力とする。

Cultureは独立したruntime context層として持たない。家族の性格は`agent_families`に残し、共有履歴はMemory、個人の立場はSelf / Memory、現在の関心はConcernで扱う。Cultureのghostテーマ、ritual、sharedMemory、cultureStanceは廃止する。

## 運用上の不変条件

- AgentごとにSelf、State、Conversation Memory、Background Experience、Tool権限を分離する。
- Event、Prediction Evaluation、Assessment、Desire、Action、Concern lifecycle、Tool実行、配送、Experience Integration、MemoryIntent、MemoryUpdate、Reflectionを追跡可能にする。
- ActionとOutboxを同じ初回transaction境界で確定する。Concernはlifecycle commitで別に確定する。Experience Integrationの入力・出力・適用結果または失敗は別の監査記録に残す。
- G1/G2のMemoryIntentはmemory-update Eventで適用する。通常応答とG3再判断後のMemoryIntentはExperience Integrationが適用し、ReflectionのFormation / ReconciliationはSession内でMemoryWriteServiceへ確定する。
- Conversation Memoryの書込みはMemoryWriteServiceだけが行い、Memory versionを照合する。旧直接INSERTを残さない。
- Background ExperienceはConversation Memoryと別Storeに保持し、起動後に更新しない。
- predictionEvaluationはFeelingではなく、Feelingを確定するのはMainAgentだけとする。
- Eventの優先順位は`message-received/human/direct`、`message-received/peer/direct`、`message-received/peer/observed`、memory-update、G3、reflectionの順とし、direct入力を待たせない。
- Queue、Outbox、Tool実行、MemoryUpdate、Reflectionはretryで重複確定しない。Reflectionは`reflection_attempts`のtarget別statusで部分成功を識別し、failed / blocked targetだけをretryする。同じSessionの反復失敗はretry countでbackoffする。
- Tool権限、期限、call数、rate limit、Conversationのturn / active数 / cooldownをRuntimeで強制する。
- Safety上の拒否と人格上の拒否を区別する。

## 関連文書

- [Prediction / Prediction Error / Background Experience Design](../spec/prediction-error-design.md)
- [Requirements](REQUIREMENTS.md)
- [Architecture](ARCHITECTURE.md)
- [Test Strategy](TEST_STRATEGY.md)
