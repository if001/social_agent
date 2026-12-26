# Agent の Event・経験・個体化の全体像

この文書は、Agent が **何をきっかけに動き（Event）**、**何を入力として判断し**、**何を更新するか**を短く俯瞰するための案内である。

詳細な契約・例外・データ項目は [Agentの動機・感情・行動モデル](AGENT_MOTIVATION_MODEL.md) と [予測・予測誤差・背景経験の設計](design/prediction.md) を正とする。本書はそれらを置き換えない。

## まず全体を一枚で見る

```mermaid
flowchart LR
    E[Event<br/>出来事・時刻・内部処理] --> I[必要最小限の入力を集める]
    I --> D[Desire Selector<br/>Desire] --> A[MainAgent が appraisal<br/>感情評価 / Action]
    A --> C[初回 commit<br/>Action・監査・Outbox]
    C --> X[Experience Integration<br/>小さな経験保存判断]
    X --> S[短中期の更新候補<br/>Memory / Relationship / Concern review]
    C --> P[G1/G2<br/>次の発話を予測]
    P --> PE[次の direct message-received で<br/>予測誤差を評価]
    S --> N[次の Event の入力]
    PE --> N
    R[Reflection<br/>複数経験を統合] --> L[長期的な更新<br/>Self / Concern / Relationship / Memory]
    L --> N
```

通常の判断をする主体は MainAgent である。予測誤差は判断材料の一つであり、それ自体が感情や行動を決めるものではない。経験が蓄積し、Reflection が長期状態へ反映することで、同じ Event に対しても Agent ごと・時点ごとに異なる判断が生まれる。

## Event の地図

```mermaid
flowchart TD
    U[message-received<br/>人間・peerからの入力] --> G{peer/observed?}
    G -->|direct / human| LOOP[通常 Agent Loop]
    G -->|observed| OG[Observation Gate]
    OG -->|engage| LOOP
    OG -->|ignore| AUDIT[Event + Gate監査のみ]
    AU[自律 Event<br/>idle / concern-formation / concern-due] --> LOOP
    ST[scheduled-task<br/>予約時刻] --> LOOP
    G3R[prediction-g3-result<br/>G3 の調査結果] --> LOOP

    LOOP --> OUT[Action と初回 commit]
    OUT --> EI[Experience Integration]
    OUT --> G12[G1/G2 予測]

    G12 --> MU[memory-update<br/>MemoryIntent の適用]
    G12 --> G3[prediction-g3<br/>深い仮説評価・調査]
    G3 --> G3R

    RF[reflection] --> REF[専用の Reflection Session]
    REF --> LONG[Memory / Self / Concern / Relationship を統合]
LONG --> SC[self_changes / self_change_records]
SC --> NEXT[Agent Core / Concern 作成]
```

| Event | 主な入力 | 主な出力・更新 | ねらい |
|---|---|---|---|
| `message-received` | 人間又はallowlist peerの発話、送信者種別、宛先性、histories、作動感情Episode、Desire、必要に応じて取得した相手文脈 | directは通常Loop、peer/observedはGateの`engage`時だけ通常Loopへ入り、発話又は`no-external-action`・Experience Integration | 人間・peerとの社会的入力を解釈する |
| `idle` | 現在の Concern、直近の経験 | 自律的な発話または拒否、Concern の継続・終了 | 自分が気に掛かる事柄を、自身の興味・感情で進める |
| `concern-formation` | 共通Contextと、選択したseed（memory / saved-article / exploration-domain） | 新しい Concern、または外部 Action なし | 継続して気に掛ける問いを形成する |
| `concern-due` | Runtimeが束縛したactive Concernと再検討対象experience batchの要約 | deactivate → create、必要時だけ発話、または無発話完了 | 一回の経験で既存Concernを閉じるか再検討し、closedなら次のConcernを作る |
| `scheduled-task` | 予約内容と時刻 | 通常 Loop の Action / Outbox / 監査 | 約束・予約を実行する |
| `memory-update` | 決定済みの MemoryIntent と RAG 候補 | Conversation Memory の create / update / no-op | LLM を呼ばず記憶だけを安全に適用する |
| `prediction-g3` | G1/G2 が示した要調査の仮説 | 仮説の支持・反証・判断不能、MainAgent 向け調査結果 | 意図・信念・関係など深い層を調べる |
| `prediction-g3-result` | G3 の調査結果 | MainAgent による再判断、必要なら Action・経験統合 | 調査結果を主体的な判断へ戻す |
| `reflection` | 複数の Event、Memory、現在の長期状態 | Memory の整理、Self / Concern / Relationship の長期更新 | 経験をまとまりとして個体化へ反映する |
| `self-change` | Reflection の self / relationship / concern 変更 | `self_changes` / `self_change_records` | 自己変化をメタ認知と後の判断へつなぐ |

### 発話するEvent／しないEvent

`idle`は自律発話の契機であり、未返信・返答待ち・連投回避を発話抑制の理由にしない。`concern-due`は、Memoryごとではなく一回のMemory確定を経験batchとして受け、Runtimeがimpactありと判断した時だけ行うConcern再検討である。`concern_due_focus`は任意の追加読取りであり、呼ばなくてもdeactivate又はno-opを判断できる。その結果に現在の具体的Desireが生じた場合だけ発話できる。

| 区分 | Event |
|---|---|
| 発話を返せる通常Loop | `message-received`、`idle`、`concern-due`、配送先を持つ`scheduled-task`、`prediction-g3-result` |
| 発話を返さないmaintenance | `concern-formation`、`memory-update`、`reflection` |

`idle`は`respond`を必須とする。その他の発話可能Eventは、Agent自身に話す動機があるときだけ発話する。特に`prediction-g3-result`は調査結果の再判断を行う経路であり、調査が完了したことだけを理由に通知するものではない。

`idle`の探索はユーザーへの報告をゴールにしない。Agent自身の知りたい欲、驚き、不満、仮説、遊びから行動し、発話は独り言、途中経過、反論、または自分が知りたい具体的な事実への問いになり得る。退屈や面倒で先送り・中断・脱線してもよいが、完了・予約・確認済みの事実は偽らない。明示的な`scheduled-task`は、自由な探索ではなく約束・役割の実行である。

優先順位はhuman/direct、peer/direct、peer/observedの`message-received`、`memory-update`、G3、`reflection` の順である。低優先度処理は、direct入力への応答を待たせない。なお `tool-result` は Tool 実行結果を監査可能に残す Domain Event であり、上表の判断 Event を補助する。

### 社会的入力と配送

`message-received`は、送信者がhumanかpeerか、直接話しかけられたか観測した投稿かを表す一つのEventである。directは同じAgent Core、Concern、Experience Integrationを通る。Conversation GoalはDesireではなく、開始するAgent自身が専用Composerで作り、開始時mode（確かめる・共有する・遊ぶ・相手を知る）を固定する。peer/observedだけは、本文、addressedTo（今回の宛先）/ replyTo（親投稿の話者と宛先）、短いSelf view、現在の感情Episode、現在の関係、少数の関連MemoryとConcern、直近自己発話を使う軽量なObservation Gateで`ignore | engage`と理由だけを決める。`engage`後だけComposerがGoalを作る。各Agentは自分の最初の出力前にだけGoalを設定し、2発話目以降は永続化したGoalとmodeを復元してGate・Composerを迂回する。継続時も同じGoal / modeのCompositionを`source: reused`、`model_calls: 0`でEventへ記録し、既存Conversation rowを更新する。即時commit層のLifecycle Modelが継続・完了・放棄を判断し、無発話だけで終了しない。`ignore`はEventと判断だけを監査し、Memory、Projection、Reflectionの候補にはしない。`engage`後の処理はdirectと同じであり、人間用／peer用のConcernや認知pipelineは作らない。なお、各Botは自分が送ったDiscord messageへのallowlist peer replyだけを短期Mapで因果的に接続し、correlationとhopを復元する。Map miss、通常投稿、再起動後は新規 ingressとして扱う。

| interaction | 受理 | 通常の`respond.content` | source返信 | 応答義務 |
|---|---|---|---|---|
| human/direct | owner humanのmention | humanへの返信 | — | ある |
| peer/direct | allowlist peerから自Bot発話へのreply（受信mentionは移行互換） | 会話目的が残る時だけsource投稿へreply。Bot mentionは生成しない | — | ない |
| peer/observed | allowlist peerの非mention投稿 | recipient省略で元投稿へのthread返信、`channel`で非mention発話 | recipientで一配送だけ選ぶ | ない |

`respond`は一つの`content`と任意の`recipient`だけを持つ。省略時はEvent発話元のDiscord投稿へのreply、`user`はownerへのmention、`channel`は非mention通常投稿、`peer`はRuntimeが束縛したpeerへのreply又は自律開始時だけのmentionであり、一Actionから一配送だけを作る。Agent CoreはBot表示名やIDを出力しない。peerについて残すMemoryは「peerがこう考えている」という代理記録ではなく、「Agentがpeerの発言をこう受け取った」というAgent所有の経験である。Runtimeだけが相手のcanonical subject、Discord ID、channel、返信metadataを扱い、モデルはIDを出力しない。

## Reflection の処理

Reflectionは通常の応答を決めるLoopではなく、蓄積した経験を長期状態へ統合するmaintenance Sessionである。外部Webの探索、ユーザーへの発話、日常的なConcern消化は行わない。

```mermaid
flowchart LR
    W[未処理の Event Experience 窓を固定] --> F[Memory Formation<br/>新しい経験を形成]
    F --> R[Memory Reconciliation<br/>関連Memoryを局所的に再統合]
    R --> C[Concern / Relationship<br/>を整理]
    C --> S[Self<br/>を長期更新]
    S --> A[対象別の監査・完了状態を保存]
```

- Session開始時に根拠となるEvent範囲を固定する。Memory Formationは最大16件のEvent Experienceから、今後も再利用すべき経験を形成する。
- Reconciliationは形成結果・利用履歴・未再検討のMemoryなどから候補を取得し、関連するMemoryを補強・更新・分割・維持する。全Memoryを一括で書き換えない。
- Memoryの整理後に、根拠Memoryを用いてConcern、Relationship、Selfを順に見直す。感情EpisodeはReflectionでは更新せず、各Eventの感情評価をRuntimeが減衰・累積する。Selfは通常Eventでは変更せず、Reflectionだけが更新できる。
- Concernは唯一のactive Concernの更新・inactive化を扱う。新規focus / motiveKindsをReflector自身は出力しない。Experience Integration又はReflectionがactive Concernをinactive化した後、`ConcernLifecycle.create`が選択したseed policy（deepen / memory / saved-article / exploration-domain）から次の一件を形成する。長く扱われず、Reflectionでも進展しないConcernもRuntimeが決定論的に`inactive`へ移し、同じcreate経路で次の関心へ移る。
- 各対象は独立したstatusと監査を持つ。失敗した対象だけを次回Sessionで再試行し、完了済みのbatchや対象は重複実行しない。Memoryが失敗した場合は後続の長期状態更新を`blocked`にする。

## 通常会話のフロー

通常peer投稿へ話しかけるかは軽量Gateが判断し、`engage`時にConversation Goal候補を作る。実際にreplyした時だけAgent所有Conversationを開始する。owner human又はallowlist peerが自Bot発話へreplyした後は、永続化したDiscord message対応から同じConversationを復元してGateを通さず、安定したGoalをMainAgentへ渡す。継続時も既存Conversation rowを更新し、再利用したGoal CompositionをEvent単位で残す。別Conversationの内容はMemory化され検索できた場合だけ利用する。

```mermaid
sequenceDiagram
    participant U as User
    participant R as Runtime
    participant M as MainAgent
    participant T as Retrieval / Tool
    participant O as Outbox
    participant X as Experience Integration

    U->>R: message-received
    R->>M: Event + 最小 Context（histories / 感情Episode など）
    M->>T: 必要な Self / Memory / Relationship 等だけ取得
    T-->>M: 根拠となる Context / Tool 結果
    M-->>R: 感情評価 + Action
    R->>O: Action・監査・配送を初回 commit
    R->>X: commit 済み結果と同じ Context
    X-->>R: MemoryIntent と Concern review
```

入力はすべてを prompt に詰め込むのではなく、Event と直近の継続情報を起点に必要なものだけを取得する。MainAgent は Event の終了時点で 感情評価 / Action を決める。DesireはDesire Selectorが決め、入力として渡す。Runtimeは構造化対象付き感情評価を適用し、既存Episodeを減衰・解消・残響へ移行する。初回 commit 後の Experience Integration は次の Action を決めず、経験を残す価値があるときだけMemoryを作り、通常EventではConcernLifecycleのreviewを1回呼ぶ。RelationshipはReflectionが複数 Memory から人物像として更新する。Event Experienceは必須だが、他の候補は不要又は失敗時にno-opとなっても、既にcommit済みのActionを巻き戻さない。

### どの状態がいつ変わるか

| 状態 | 通常 Event | Memory Update | Reflection |
|---|---|---|---|
| 感情評価 / Action | 今回だけ確定する | 変更しない | 直接の Action は決めない |
| Conversation Memory | Experience Integration が候補を判断する | MemoryWriteService が適用する | Formation / Reconciliation で整理する |
| 感情Episode | Runtime が今回感情評価を減衰・累積して更新する | 変更しない | 変更しない |
| Relationship | 変更しない | 変更しない | 複数経験を根拠に人物像として長期的に更新できる |
| Concern | Event種別のcreate / focus。Experience IntegrationはFocus 1件だけを即時更新できる | 変更しない | 既存Concernを横断的に統合・具体化・遅延closeする。createはしない |
| Self（self person_model） | 直接変更しない | 変更しない | 複数経験と Memory 根拠に基づいて更新できる |

Conversation Memory の書込み経路は常に `MemoryWriteService` である。候補が既存記憶と合わない、または古くなった場合には、create / update だけでなく no-op も選べる。

## 予測誤差は「判断材料」である

```mermaid
flowchart LR
    P0[前回の予測 P(t-1)] --> OBS[今回の direct message-received を観測]
    OBS --> E[ G1/G2 が誤差を評価<br/>一致・意外性・差異・不確実性・原因帰属]
    E --> CTX[次回の Prediction Context]
    CTX --> DS[Desire Selector]
    SELF[Self / Concern / Relationship<br/>Memory / 背景経験] --> DS
    DS --> D[Desire]
    D --> APP[MainAgent の appraisal]
    APP --> MF[感情評価]
    APP --> ACT[Action]
```

1. direct入力への応答後、G1/G2 は同じ相手の次の発話を予測する。
2. 次の同一subjectからのdirectな`message-received`を観測したとき、前回予測との誤差を評価する（最初のターンには前回予測がない）。
3. 評価結果は Desire Selector の入力として渡される。
4. Desire SelectorがSelf、Concern、Relationship、Memory、背景経験と合わせてDesireを決め、MainAgentが感情評価とActionを決める。

そのため「予測が外れた → 必ず不安になる」「誤差を減らす → 相手に迎合する」ではない。同じ誤差でも、確認する、検索する、記憶を疑う、信念を維持する、話題を変える、何もしない、といった異なる選択があり得る。G1/G2 が 感情評価 を確定することはない。

## 経験が個体化につながる流れ

```mermaid
flowchart TD
    EV[Event と観測] --> J[今回の判断・Action]
    J --> RES[相手の反応 / Tool 結果 / 成否]
    RES --> HS[histories / ProcessState<br/>直近の会話・試行のsignal]
    RES --> MI[MemoryIntent]
    MI --> MW[MemoryWriteService]
    MW --> CM[Conversation Memory]

    CM --> NEXT[次の判断・次の予測]
    HS --> NEXT
    BE[Background Experience<br/>起動後は不変] --> NEXT

    CM --> RF[Reflection]
    EV --> RF
    RF --> SELF[Self person_model]
    RF --> STATE[EmotionEpisode / Concern / other person_model]
    SELF --> NEXT
    STATE --> NEXT
```

- **histories** は直近のuser / assistant / peerの発話履歴である。Tool結果や監査metadataを含まず、現在Eventを重複させない。ProcessStateは直近の試行・活動のsignalを持つ。
- **Conversation Memory** は会話・観測から得た、後の判断に効く具体的な経験の要点である。起動後に増減する。
- **Background Experience** は Agent が事前に持つ AI としての対話・探索経験である。Conversation Memory とは別 Store で、起動後は更新しない。
- **Reflection** は多数の経験をまとめて見直す。新しい経験を形成し、関連する既存記憶だけを局所的に再統合したうえで、必要なら Self、Concern、Relationship へ反映する。Runtimeが各Eventで感情評価を適用する。

個体化とは、固定パラメータを増やすことではない。Agent ごとに異なる Conversation Memory、関心（Concern）、関係、自己認識と、そこからの解釈が次の予測・欲求・行動を変えていく循環である。背景経験は共通の出発点になり得る一方、会話から得た経験と Reflection が、その Agent 固有の現在地を作る。

## 読み方の目安

- 「今この発話にどう応答するか」を追う: **通常会話のフロー**
- 「なぜ予想外の反応が次回の態度に影響するか」を追う: **予測誤差**
- 「経験が性格・関心・関係にどう残るか」を追う: **経験が個体化につながる流れ**
- Event ごとの権限、失敗時の扱い、厳密なデータ契約を確認する: 正規文書を参照する
