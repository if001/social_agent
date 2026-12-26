> 2026-12-18 注記: 現行実装では`identity`、`disposition`、`selfStory`、`relationships`を独立フィールドとして持たない。自己認識は自分に対する`person_model`、Relationshipは相手に対する`person_model`、Valuesはperson_modelの`values` aspectとして扱う。本仕様の該当記述は設計経緯として残す。`commitments`も独立fieldとして持たず、明示的な約束はMemory、進行中の義務はConcern、期限付き義務はScheduled Taskで扱う。

> 2026-12-19 注記: 感情は対象付きEmotionEpisodeとして保持し、Agent Coreは対象付きの感情評価と解消を返す。RuntimeがEventごとに減衰・解消・残響を適用し、ProcessStateは現在の活動への評価を作る。受け身のやり取りだけではangerを作らない。angerは価値・境界・意図への具体的な妨害をEventとContextから評価できる場合だけAgent Coreが返す。本仕様のFeeling、Mood、AffectDynamicsに関する記述は旧設計の経緯として残す。現行仕様は[感情の概念整理](emotion-motivation/emotion.md)と`docs/D2/REQUIREMENTS.md`のFR-9を参照する。

# 自律パーソナルエージェント — 実装に向けた設計

## 1. 位置づけ

本ドキュメントは、概念設計[PROJECT_OVERVIEW.md](../../D1/PROJECT_OVERVIEW.md)を実装可能な構造へ落とし込む設計である。概念設計を上位とし、実装上の判断は `docs/D2/REQUIREMENTS.md`、`docs/D2/ARCHITECTURE.md`、`docs/D2/AGENT_MOTIVATION_MODEL.md` に従う。

本ドキュメントでは主に以下を定義する。

- Agentを構成する主要ブロック
- Self / State / Concern / Relationship / Memoryの構造
- Event / Observation / Assessmentの境界
- Agent Coreの入出力
- State PatchとConcern lifecycle
- Reflectionと個体化
- Memory Retrieval
- Internal Eventと自律行動
- 複数botにおける共通状態と個体状態
- LLMと通常コードの責務分担
- 安全性・権限制約との境界

## 2. 実装上の基本構成

- D-01：AgentをAgent Runtime、Context Builder、Agent Core、Agent Stateの4ブロックで構成し、応答後の後処理を応答配送から分離する。

```text
┌──────────────────────────────┐
│        Agent Runtime         │
│ Event / Schedule / Tool      │
│ Permission / Persistence     │
└──────────────┬───────────────┘
               │
               ▼
┌──────────────────────────────┐
│       Context Builder        │
│ State Selection              │
│ Memory Retrieval             │
└──────────────┬───────────────┘
               │
               ▼
┌──────────────────────────────┐
│          Agent Core          │
│        LLM Reasoning         │
└──────────────┬───────────────┘
               │
               ▼
┌──────────────────────────────┐
│         Agent State          │
│ Self / Mood / Concerns       │
│ Relationships / Memory       │
└──────────────────────────────┘
```

### Agent Runtime

外部Eventの受付、Agent Coreの起動、Tool実行、State永続化、Scheduler、Outbox、安全性・権限チェックなどを担う通常コード層。

### Context Builder

Agent Coreへ渡すContextを構築する薄い層。Self、State、histories、作動感情Episode、Desire、Prediction Context、Relationship、Relevant Memory、Available Tools、Runtime Constraintsなどを選択する。Context Builderは認知モジュールではなく、Prompt / Context構築のための実装上の責務である。

### Agent Core

LLMを中心とする解釈・意思決定層。Desire Selectorが決めたDesireを入力に、構造化された感情評価・解消と最終Actionを一つの構造化出力として返す。Memory、Relationshipの持続更新判断は応答commit後のExperience Integrationへ分離し、MoodはRuntimeがFeelingから決定論的に更新する。

### Agent State

Agent自身の継続性と個体差を保持する状態。Self、Mood、Concerns、Relationships、Memoryを含む。

## 3. 全体処理フロー

通常Interactionは以下の順に処理する。Tool loopはDeep Agent内部に置く。

```mermaid
flowchart TD
  E[Event] --> R[Runtime / Observation / Context Builder]
  R --> C[Agent Core Deep Agent]
  C <--> T[Tool実行・結果]
  C --> O[Final Feeling / Action]
  O --> V[Runtime検証・RunとTool履歴保存・Outbox登録]
  V --> D[応答配送]
  V --> EI[Experience Integration]
  EI --> S[Memory / Relationship commit]
  S --> RF[Event駆動Reflection]
```

- Agent Coreは、Event、Desire、bounded histories、作動感情Episode、必要に応じてToolで取得したContextを使い、Event終了時の感情評価と最終Actionを同じ構造化出力で確定する。
- Runtimeは感情評価を `assessment` として分離し、Actionを `output` として扱う。
- ActionとOutboxを一つの初回transactionで確定する。Concernは別のlifecycle commitで確定する。Runtimeはその後にFeelingからMoodを更新し、Experience IntegrationはMemory、Relationshipだけを判断・適用する。後続失敗は初回commitを巻き戻さない。
- Memoryの圧縮、Self更新、Concern / Relationshipの長期整理は、別EventのReflectionで行う。
- 応答配送はcommit後のOutboxから行い、配送障害とAgentの判断確定を分離する。

## 4. Stateの時間スケール

- D-02：StateをSelf、State、histories、Runtimeの層に分け、外枠を構造化し内容は自然言語とする。

```text
長期:
Self（identity / disposition / selfStory / commitments）

複数Event:
State（mood / concerns / relationships）
Memory（検索可能な経験）

直近:
histories（直近の会話履歴）
作動感情Episode（active / residualの作動集合）
ProcessState / rewardSignals

今回のEvent:
Final Assessment（Feeling）
Desire
Action
State Patch

Runtime:
Event / Observation / Tool実行 / 検証 / transaction
```

これにより、その場では怒るが人格は変わらない、数日間気分を引きずる、未完了の関心が後から再浮上する、類似した経験が積み重なると価値判断が徐々に変わる、といった変化を区別する。

## 5. State Schema

### 5.1 Self

```ts
type Self = {
  identity: string;
  disposition: string;
  selfStory: string;
  commitments: string[];
};
```

- `identity`: 自分が誰であるか
- `disposition`: 何に価値を感じ、どう意味づけやすいか
- `selfStory`: 経験から形成された現在の自己理解
- `commitments`: 守りたいもの、続けたい関係、譲りたくないこと

Shared / Initial / Acquired Dispositionは、初期化・監査・Reflectionでは区別してよい。通常Interactionでは、統合された現在の `disposition` を基本入力とする。Values、Interests、Preferences、Role、Raison d'être、Self Continuityは独立フィールドとして持たず、`disposition`、`selfStory`、`commitments`、Memory、Concern、Relationshipへ統合する。

### 5.2 State

```ts
type AgentState = {
  mood: {
    updatedAt: string;
    levels: Partial<Record<Emotion, number>>;
  };
  concerns: Concern[];
  relationships: Relationship[];
};

type Concern = {
  id: string;
  focus: string;
  motiveKinds: MotiveKind[];
  status: "active" | "inactive";
};

type Desire = {
  focus: string;
  intention: "understand" | "verify" | "explore" | "express" | "challenge" | "connect" | "protect" | "play" | "rest";
};

type Relationship = {
  subjectId: string;
  description: string;
};
```

Moodは複数Eventへ影響する背景的な気分であり、RuntimeがFeelingの減衰累積から更新する感情カテゴリ別ベクトルである。Concernは現在気に掛けていて次のEventにも残る事柄であり、`focus`は一つの関心対象、`motiveKinds`はそれが残る動機の向きを表す。根拠の出来事・会話ログはMemory / Event Experience、実行日時はScheduled Task、今回の行為はDesireへ置く。Concernは未解決課題だけに限らない。Relationshipは特定の相手との関係そのものの現在状態であり、プロフィール情報の保存先にはしない。

- D-59：Concernの現在状態は`concerns`、履歴は`concern_activities`に分離する。removeは`deleted_at`で論理削除し、Activityの所有AgentはConcernから求める。重複したAgent IDと旧State JSONを正本として保持しない。

FeelingはEventへの短期反応であり、独立した長期状態として残し続けない。Agent Coreへは、保存するEmotionEpisodeから選んだactive / residualの作動集合だけを渡す。

### 5.3 Memory

```ts
type Memory = {
  id: string;
  agentId: string;
  kind: "episodic" | "semantic" | "self-related" | "self-change" | "common-ground";
  content: string;
  occurredAt: string;
  createdAt: string;
  relatedSubjectIds: string[];
  evidenceEventIds: string[];
  evidenceMemoryIds: string[];
  version: number;
};
```

会話由来Memoryは単一のStoreに保持し、`kind` を属性として持つ。会話由来Memoryの種類ごとに保存経路を分けない。Reflectionが生成するMemoryは原則として `episodic` とし、Semantic、Self-related、Self-change、Common Groundは必要に応じてtagまたは監査記録として扱う。

生成済みの背景経験は、会話由来Memoryとは別Storeに保持する。背景経験は起動後に変更せず、初期化時に定義ファイルから置換する。会話で得た経験は背景経験へ書き戻さず、会話由来Memoryとして保持する。

### 5.4 histories

historiesは直近の会話履歴であり、user / assistant / peerの発話内容とoccurredAtだけを持つ。Tool結果、監査metadata、完全なAction記録は含めない。交互を前提にせず、assistantだけであってもよい。Context Builderは直近6件までを渡し、現在Eventを重複させない。

### 5.5 Runtime

1 Event内でのみ使う一時状態には、Event、Observation、取得Memory、Tool実行、histories、作動感情Episode、Model call予算、検証結果などを含む。

## 6. Disposition

Dispositionは、

> Agentが何に価値を感じやすく、出来事をどのような意味として受け取りやすいかという傾向

である。Shared Disposition、Initial Individual Disposition、Acquired Dispositionの由来は、初期化・監査・Reflectionでは区別してよい。

- Shared DispositionはAgent Family全体の設定であり、原則として個体の経験からは変更しない。
- Initial Individual Dispositionは生成時点の小さな個体差であり、探索の初期の種として扱う。
- Acquired Dispositionは経験から形成されるが、独立フィールドにはせず、現在の `disposition`、`selfStory`、`commitments` へ反映する。

Acquired Dispositionは毎Eventで更新しない。類似経験の反復、強く意味を持つ経験、Self Storyを書き換える経験、継続的な価値判断の変化が見られた場合に、Reflectionで更新する。

## 7. Self

Selfは比較的安定した自己認識であり、Identity、Disposition、Self Story、Commitmentsの4項目で表す。

- Identity: 自分が何者であるか。
- Disposition: 何に価値を感じやすく、どのような意味解釈をしやすいか。
- Self Story: 経験を踏まえた現在の自己理解。
- Commitments: 守りたいもの、続けたい関係、譲りたくないこと。

Values、Interests、Preferences、Role、Raison d'être、Self Continuityは、独立した必須フィールドとして持たない。価値観や好みはDispositionとSelf Storyに、役割や存在意義はSelf StoryとCommitmentsに、長期的な興味はMemoryとConcernに現れる。

通常InteractionはSelfを直接変更しない。Selfの変更はReflectionだけが、Memory根拠と理由を伴って行う。

## 8. Event

- D-03：EventとObservationを分離し、Observationに意味解釈を含めない。

Agent Loopの起点を `Event` とする。

```ts
type Event =
  | UserMessageEvent
  | ToolResultEvent
  | TimeEvent
  | ExternalEvent
  | InternalEvent
  | SystemEvent
```

- `user-message`: ユーザーや他者からの発話。
- `tool-result`: Web検索、ファイル操作、外部APIなどの結果。
- `time`: 時間経過や予定時刻。
- `external`: 外部サービスや他AgentなどからのEvent。
- `internal`: `idle`、`concern-due`、`concern-formation` などScheduler内部契機。
- `system`: 起動、停止、Memory変更、モデル更新、権限変更、Scheduled Taskなどシステム由来のEvent。

Eventには入力経路を表すDomain Event `kind` と、Schedulerが発火した目的を表す `targetKind` がある。両者を混同しない。

```ts
type BaseEvent = {
  id: string;
  agentId: string;
  kind: EventKind;
  occurredAt: string;
  payload: unknown;
  source?: string;
  causationId?: string;
  correlationId?: string;
};
```

## 9. Observation

EventとObservationを分離する。

```text
Event
  客観的に発生した出来事

Observation
  Agent Coreが認識できる形へ整えた入力

Subjective Meaning / Final Assessment
  そのObservationがAgent自身にとって何を意味したか
```

```ts
type Observation = {
  eventId: string;
  kind: EventKind;
  summary: string;
  facts: string[];
  observedAt: string;
  actor?: { id: string; type: "human" | "agent" | "tool" | "system" | "unknown" };
  source?: { type: "terminal" | "discord" | "agent" | "tool" | "scheduler" | "system" | "unknown"; id?: string; direct: boolean };
  causationId?: string;
  correlationId?: string;
  content?: unknown;
};
```

Observationの時点では、意味解釈やFeelingを含めない。

Event完了後には、commit済みのAction、Tool結果、状態変化を根拠にExperience IntegrationがEvent Experience（具体的なsummaryとfacts）を形成できる。これは開始時Observationとは別の永続記録であり、固定trigger reason、Feeling、Desireを含めない。ReflectionのMemory Formationと関連Event検索は、Event Experienceを持つEventだけを根拠にする。

永続化では、`events`は不変の論理EventとそのObservationの正本、`agent_runs`は同じEventに対するretryを含む実行attemptの判断入力・出力の監査である。同じEventを再試行してもEvent Experienceは一度だけ形成し、MemoryやReflectionの経験を重複させない。`tool_executions`はRunの完全なTool監査であり、通常のEvent Experienceや検索対象にしない。Event Experienceは意味表現の正、Event Projectionはそのembeddingと検索状態だけを持つ再生成可能な派生indexとする。検索対象のG3 Eventも、Experience Integrationを完了してからProjectionを作る。通常CRUDは型付きschemaに基づくrepositoryを通し、vector ranking、lease claim、advisory lockなどPostgreSQL固有の操作だけをrepository内の限定SQLに閉じる。

## 10. Feeling

Feelingは、現在のAgentがこのEvent / Observationをどう受け取ったかに伴う、短期的な感情反応である。

```text
Observation
+
Self
Disposition
State
Memory
Relationship
histories / 作動感情Episode
        ↓
Agent Core
        ↓
Final Feeling
```

FeelingはActionを正当化するために作らない。Event、再解釈、取得したContext、Tool結果を踏まえたEvent終了時の評価として、Agent Coreが最終Actionと同じ構造化出力で確定する。

Feelingは固定された感情カテゴリから異なる1〜3件と各強度1〜5で返し、出来事の説明、理由、願望、計画、Actionを混ぜない。

## 11. Feeling / Mood

Feelingは特定のEventへの短期的な感情反応である。`joy`、`sadness`、`anger`、`surprise`、`anxiety`、`vigilance`、`boredom`、`relief`、`pride`、`curiosity`から異なる1〜3件を選び、各々の強度を1〜5で表す。原則としてTransientであり、独立した長期状態として保存しない。

MoodはFeelingより持続し、次の複数Eventへ影響する背景的な気分である。Runtimeが現在のMoodと今回Feelingに、Agentごと・感情ごとの半減期、加算係数、上限値を適用して構造化ベクトルとして更新する。LLMはMoodを直接出力・更新しない。設定変更は以後の更新だけに反映し、Feeling履歴の再計算は行わない。

```text
穏やかで、好奇心が強まっている。
```

`anger -> respond` のような固定の行動ルールは持たない。感情はActionを一意に決定する命令ではなく、選択を偏らせる主観的文脈とする。

## 12. Desire と Concern

Desireは、今回のEventを受けて「今、何をしたいか」を表す今回限りの判断である。保存状態として重複させず、Desire Selectorの出力に含める。

Concernは、現在気に掛けていて、次のEventにも残る事柄である。感情、価値、関係、未完了課題、約束、継続中の関心を含む。

### 12.2 Concern close判定

Concern Reviewは、focus/motiveKinds、keepReviewCount、今回のobservation/experience/currentDesire/createdMemoriesを意味として読む。keepReviewCountが5回以上なら、現在も続ける具体的な根拠がない限りcloseを強く検討する。

| closeReason | 判定 |
|---|---|
| satisfied | 関心の目的・問い・確認が満たされ、もう行動を動かさない |
| abandoned | 価値・進展可能性・関係の前提を実際に失った |
| superseded | 別の関心・目標・関係が置き換えた |
| stagnant | keepReviewCountが5回以上で、今回も進展・次行為・新しい問いがない |
| bored | keepReviewCountが5回以上で、別の関心への移動や関心の薄れがある |
| stale | 現在の入力だけでは判定できないため、このReviewでは選ばない |

Commitmentはkeep理由にしない。現在のobservation/experience/currentDesireに具体的な次行為・問い・確認がある場合だけkeepする。keepもConcern Activityとして保存する。

### 12.0 Commitmentの生成・更新

Commitmentは、長期的に守りたい原則・役割・約束、続けたい関係、譲りたくないことを表す。今回のDesire、Mood、Scheduled Task、Concernの対象、Relationshipの人物説明、単発の出来事を含めない。

Self Reflectorは、確定Memoryに反復経験・強い経験・既存Selfとの明確な矛盾がある場合だけSelfを変更する。Commitmentは、反復して守る価値・原則、明示的に引き受けた役割・約束、長期的に続けたい関係の前提、一貫させる譲れない条件がある場合だけ追加する。役割・約束の明確化、価値の優先順位の変化、現在の行動との矛盾がある場合だけ更新し、明示的な解除・役割の終了・価値として守らない判断・別Commitmentへの置換がある場合だけ削除する。単なる失敗・退屈・一時的な不満では変更しない。変更不要ならselfを省略し、出力時は完全なSelfを返す。commitmentsは各400文字以内、最大12件とする。

### 12.5 MoodとAttention

Attentionは、active Concern、PersonBasicKnowledgeのgap、相手に関するMemory、RelationshipStability、MoodからID-free候補を作る。RelationshipStabilityはPersonBasicKnowledgeのcore field（callNameとoccupation/location）を知識として持っているかで判定し、PersonFamiliarityはcoverageとして扱う。

botごとに`concern / gap / followup / novelty / stability / social`の重みをinitial selfへ設定できる。anxiety / vigilanceはgap・stability・followupを上げ、calm / joyはconcern・noveltyを上げ、boredomはnoveltyを上げる。AttentionはDesireを決定せず、上位3件をDesire Selectorへ渡す。age / livingSituationも他のPersonBasic fieldと同じく候補にできる。

### 12.4 PersonBasicKnowledge

Relationshipは価値観・境界・コミュニケーション・距離感を持つ人物モデルとして維持する。PersonBasicKnowledgeはMemoryを正本とする派生索引で、基本情報のcoverageだけを持つ。

```text
PersonBasicKnowledge:
  callName / pronouns / language / timezone / location
  occupation / affiliation / workStudyStatus
  livingSituation / age

status:
  unknown / known / stale
```

初期値はunknownで、fieldごとに`natural | if-relevant | do-not-ask`の質問方針を持つ。unknownは質問義務ではない。stableはcallNameがknown、かつoccupationまたはlocationがknownの場合だけtrueとし、stable=falseの間はEventが直接要求する場合を除きConcernの深い話題を優先しない。

Reflectionではsubject × fieldごとに既存のハイブリッドRAGでMemoryを検索し、候補Memoryから1回1claimでvalueを作る。PersonBasicKnowledgeはvalue、status、lastConfirmedAt、evidenceMemoryIdsを保存する。claimはvalueだけを持ち、assertionとconfidenceは持たない。knownのfieldもlastConfirmedAtより後の新しいMemoryがあればstaleを待たずに再抽出し、新しいvalueが確定した場合は以前のvalueを保持せず上書きする。旅行・論文・予定・興味・価値観・境界はMemoryまたはRelationshipに置き、PersonBasicKnowledgeへ保存しない。Memoryのschemaやkindは変更しない。

Desire SelectorはPersonBasicKnowledgeのcoverage、askPolicy、value、Relationship、Memoryのhookから質問を決める。Agent Coreはknown valueだけをpersonBasicValuesとして受け取り、呼び名・仕事・所属・生活場所を自然な会話に使う。coverageとaskPolicyはAgent Coreへ渡さない。基本情報がunknownの相手には深い話題を求めず、自然なhookがある場合だけ基本情報を聞く。age / livingSituationも他の基本情報と同じく、自然なhookがある場合だけ質問する。

### 12.3 substrateと行動境界

substrateはsoftware-agentとしての器、物理的存在の不在、移動・物体操作・直接知覚の不可、物理的な待ち合わせ・移動・受け渡し・実時間観測の不可を構造化して持つ。器・思考の実装・Memory・Toolの交換可能性は、構造値の説明ではなく「器が変わっても自分は続く」等の自然言語の連続性として保持する。Agent Coreはこの境界を常時制約として持ち、詳細はsubstrate_getで取得する。Desire SelectorとConcern生成もこの境界を入力とし、物理世界の行動をDesireやConcernの対象にしない。必要な場合はユーザーへの依頼や観測情報の要求へ変換する。

### 12.1 Concern、Conversation、motiveKind、intentionの責務

| 概念 | 責務 | 時間範囲 | 決めるもの |
|---|---|---|---|
| Concern.focus | 長期的に関心を向ける対象 | 複数Event | 対象 |
| Concern.motiveKinds | focusへ向ける関心の方向 | 複数Event | curiosity / verification / relationship / commitment / expression / play / self-continuity / avoidance |
| Conversation | 複数Eventを束ねる会話文脈 | 複数Event | thread、participants、status、counter |
| Desire.focus | 今回働きかける対象 | 今回Event | 具体的対象 |
| Desire.intention | 今回の行動方向 | 今回Event | understand / verify / explore / express / challenge / connect / protect / play / rest |

ConversationはConcernの子ではなく、Concernと直交する並行文脈である。同じConcernに複数のConversationが対応し、1つのConversationが複数の話題に触れてよい。ConversationはGoalやmodeを持たず、話題はEventごとのDesireが決める。

`conversations`はAgent所有のthread、participants、status、開始／最終Event、counterの正本であり、`conversation_messages`を外部messageとの対応とする。statusは`active | inactive`だけを持ち、`completed` / `abandoned` / `paused`を持たない。activeは同時進行の枠を消費し、maxTurns到達又はTTL超過でinactiveになる。inactiveへのbotの返信は応答せず、新しいConversationも開始しない。humanの返信は例外で、participantなら同じuser-bot Conversationをactiveに戻して継続し、participantでなければ返信先messageの送信者とhumanのpair、そのmessageをrootとする新しいactiveなConversationを開始する。同じConcernの話題を後日扱う場合は、独立した新しいroot又はidle Eventから新しいConversationを開始できる。Conversationに属さない通常会話メッセージへの返信は、その通常会話メッセージをrootとする新しい2人会話を開始する。通常会話メッセージはbotとuserのどちらが送信してもよい。受信した返信Eventから開始できるのは、返信先の通常会話メッセージが現在のAgent自身の送信したものである場合に限る。通常会話メッセージへbotが返信する経路では、通常会話メッセージの送信元がbotでもuserでもよい。

Desire Selectorは、Eventの事実・依頼、Concern.focusとmotiveKinds、Histories、Self、Relationship、Mood、PredictionContextを総合してintentionを決める。EventとruntimeConstraintsは常に優先する。

Observation Gateは通常peer投稿を扱うかと理由だけを決める。Peer Initiation GateとIdle Conversation Gateは、新しい会話を始めるか既存Conversationを続けるかだけを決める。Goal ComposerやConversation Lifecycleは持たない。idleのresumeは最後のpeer inbound・24時間以内・maxTurns未満・cooldown外・同一peer activeなしの場合だけ許す。cooldownはinbound QueueでAgent Core前に遅延し、他のdue Eventは処理する。hopは持たない。

旧Motive、activeMotive、Intention、独立したDesire状態は使用しない。

## 13. Desire と Action

DesireはDesire Selectorが必須で一つ選び、Agent Coreへの入力になる。

Gate後にDesire Selectorが、今回のEvent、現在のConcern、Histories、Self、Relationship、MoodからDesireを一つ決める。Agent CoreはそのDesireを入力として受け取り、Tool利用・応答・質問・共有・拒否などのActionだけを決める。DesireはConcernの言い換えではなく、具体的な対象と今回の向きを持つ。Concernが空であることは停止理由にならない。

最終Actionは次の2種類である。

- `respond`: 相手へ応答する。拒否、保留、非実行を相手へ伝える場合も、この一つの配送Actionで本文として表す。
- `no-external-action`: Eventごとの発話契約が許す場合に、Actionを配送せず完了するために使う。内部Event、会話目的が満たされたpeer/direct、認知後も具体的な発話動機がないpeer/observed Eventで明示的に使え、idleでは選択しない。Tool利用の有無とは独立する。

`no-external-action` は外部への配送を行わないが、理由付きのActionとして監査ログに残す。idleでは選択できず、情報が不十分なら`respond`で不十分な旨を伝える。peer/directではreply自体を返答義務にせず、Desireで表した会話目的が満たされ、新しい対象がなければこれを選べる。peer/observedの`engage`は発話義務ではなく、具体的な問い、判断を変える差分、次行為への影響、自発表現がなければこれを選べる。active Conversationの終了は、このActionだけで機械的に決めず、Goal・今回の観測・Actionを受けたLifecycle Modelが`complete`又は`abandon`と判定した場合だけ行う。Bot間応答はsource投稿へのDiscord replyとし、Bot宛mentionを生成しない。長期協力、礼儀、採用、感謝、同意、言い換えは単独の発話理由にしない。ユーザーからの返信待ちは沈黙理由にしない。夜間は設定された時間帯にidle Eventを発生させない。

## 14. Scheduled Task

明示的な時刻に実行する責務は、心理状態から分離してRuntimeが管理する。主経路は人から明示された将来・定期依頼であり、Agent自身の予約は時刻が本質的な観測・時間差比較・明示的な将来履行に限る。

```ts
type ScheduledTask = {
  id: string;
  agentId: string;
  executeAt: string;
  instruction: string;
  status: "scheduled" | "running" | "completed" | "cancelled" | "failed";
  attempt: number;
  sourceEventId: string;
  sourceRunId: string;
  executionEventId?: string;
};
```

- `schedule_task` ToolはTaskを登録するだけで、instructionをその場で実行しない。
- list / cancel / update Toolは予約データの参照、取消、変更だけを行う。updateは所有Agentの `scheduled` Taskだけを変更できる。
- Schedulerはdue Taskをleaseし、`kind: "system"` かつ `targetKind: "scheduled-task"` のEventを生成する。
- Agent RuntimeはそのEventを通常どおり処理し、Agent Core、Tool loop、Outboxを利用する。
- Event完了後にTaskをcompletedへ、再試行可能な失敗ではbackoffを設定し、上限到達後にfailedへ遷移させる。
- Task、Event、Runを関連づけ、同一attemptを二重実行しない。
- 約束の意味はMemory、実行責務はScheduled Taskを正本とする。

## 15. Relationship

Relationshipは、他者や集団との関係についての軽量な現在認識である。

```ts
type Relationship = {
  subjectId: string;
  description: string;
};
```

例:

```text
subjectId: user-main
description:
  技術設計について率直に議論できる関係。
  自分から異論を出しても問題ないと感じている。
```

Relationshipを親密度や信頼度の数値へ還元することは前提としない。対象種別は `subjectId` とMemoryのsubjectで区別し、旧Social Contextの `subjectType`、`context`、`updatedAt` は独立フィールドとして持たない。

## 16. Memory

会話由来Memoryは論理的に次の用途を区別するが、物理的な保存経路は一つとする。生成済みの背景経験は、会話由来Memoryとは別Storeに保持する。

- `episodic`: 過去の出来事。
- `semantic`: 出来事から抽出された比較的安定した知識。
- `self-related`: 個体化やSelfの形成に関わる経験。
- `self-change`: Self変更の監査記録。
- `common-ground`: 両者が共有しているとAgentが考える知識。

初期の物理モデルはEpisodic Memoryを中心とし、Semantic、Self-related、Self-change、Common GroundはtagまたはReflection結果として扱う。

```ts
type Memory = {
  id: string;
  agentId: string;
  kind: "episodic" | "semantic" | "self-related" | "self-change" | "common-ground";
  content: string;
  occurredAt: string;
  createdAt: string;
  relatedSubjectIds: string[];
  evidenceEventIds: string[];
  evidenceMemoryIds: string[];
  version: number;
};
```

Memory本文は、出来事・得たこと・今後の意味が読める短い検索可能な経験テキストとする。`importance`、`retrievalPriority`、`purpose`、`sourceAgentId`はMemoryの正本に持たない。伝聞と直接経験の違いはAgent所有の経験本文と根拠Eventで表す。

```text
自発的な探索が実際に役立つという自己理解に強く影響した経験。
```

### 16.1 背景経験Store

背景経験は、起動前に生成したAgent自身のAIとしての対話・探索経験である。Agentは自分がAIであり、if001に作成されたことを認識する。会話由来Memoryとは別Storeに保持し、起動後に変更しない。初期化時に定義ファイルから置換する。人間の年齢、出身地、家族構成は持たない。

```ts
type BackgroundProfile = {
  nature: "AI";
  createdBy: "if001";
  origin: string;
  purpose: string;
  experienceScope: string[];
  values: string[];
  recurringTopics: string[];
  communicationHabits: string[];
};

type BackgroundExperience = {
  id: string;
  agentId: string;
  occurredAt: string;
  phase: "最初期" | "初期" | "中期" | "最近";
  place: string;
  participants: string[];
  relationship: string;
  action: string;
  feeling: string;
  outcome: string;
  lesson: string;
  importance: string;
  tags: string[];
};
```

背景経験は、予測、解釈、Relationship、Self Storyの材料として参照する。今回のユーザーとの共有経験を含めない。複数ユーザーA/B/C、作成者if001、Web探索、Tool実行の過去として扱う。会話で得た経験は背景経験へ書き戻さず、会話由来Memoryとして保持する。

## 17. Memory / Background Experience Retrieval

すべてのMemoryと背景経験を毎回Agent Coreへ渡さない。Retrievalは、

```text
Observation
+
Current State
+
Concern
+
Relationship
→ Relevant Memory Query
```

として行う。

```text
1. ObservationとStateからQuery生成
2. lexical / vector / subject / recencyを組み合わせて検索
3. 上位候補をContext Builderへ返す
4. Agent CoreのToolまたは初期Contextへ投入
```

会話由来Memoryと背景経験は別Storeに保持するが、検索のQuery生成、順位付け、候補選択は共通にする。検索結果には、会話由来Memoryか背景経験かの由来を付ける。

検索Query生成や候補選択の一部をLLMへ任せてもよいが、検索自体は通常コードで行う。検索結果はAgent所有権、件数、Context token budgetで制限する。

## 18. Agent Core Input

- D-04：Agent Coreは選択済みのContextとDesire Selectorのdesireを受け、feeling、actionを構造化出力する。

Agent CoreへAgentState全体を毎回渡さず、Context Builderが関連情報を選択する。

```ts
type AgentCoreInput = {
  run: {
    runId: string;
    eventId: string;
    agentId: string;
    occurredAt: string;
    transport?: { expiresAt: string; replyTo?: string };
  };
  observation: Observation;
  desire?: Desire;
  histories?: HistoryMessage[];
  persona?: BotPersona;
  currentSelf: CurrentSelf;
  state: CurrentAgentState;
  memories: Memory[];
  memoryRetrievalTrace: MemoryRetrievalTrace[];
  availableTools: ToolDefinition[];
  runtimeConstraints: string[];
  limits: RunLimits;
};
```

`AgentCoreInput` はAgent Coreへ渡す選択済みContextである。Runtimeはこれと別に、versionを含む完全なPersistent Stateを保持し、Concern lifecycleの検証・commitだけに使う。Context BuilderがConcern本文を選択から除外しても、永続Stateを欠損・加工してはならない。

Self、Memory、Relationshipの本文は初期Contextへ一括投入せず、必要なものを `self_get`、`memory_search`、`relationship_search`、`user_context_get` などのToolで取得する。通常Agent Coreは、唯一のactive ConcernをIDなしの自然言語viewとして返す`concern_get` Toolで取得する。Concernの一覧・本文・履歴を読むToolは公開しない。inactive ConcernはDBとDebugの監査履歴にだけ残し、新Concernの形成はSelf、Memory、Relationship、経験、substrateを根拠とする。`concern_due_focus`はconcern-due専用Toolである。`concern_propose`は持たない。

## 19. Agent Core Output

Interactionの最終出力と実行記録は分ける。

```ts
type AgentCoreOutput = {
  action: FinalAction;
};

type AgentRunResult = {
  assessment?: EventAssessment;
  output: {
    desire?: { focus: string; intention: string };
    action: FinalAction;
  };
  toolExecutions: ToolExecutionRecord[];
  budget?: RunBudget;
};
```

Desire Selectorは`{ focus, intention }`だけを構造化出力し、Agent CoreはFeelingとActionを構造化出力する。通常Ollama経路ではJSON Schemaを`withStructuredOutput(..., { method: "functionCalling" })`のfunction toolへ渡し、function argumentsだけを候補出力として受ける。DeepAgent経路では`toolStrategy`のstructured output toolへ同じdescription付きJSON Schemaを渡す。field descriptionは出力意味をモデルへ伝えるために保持し、RuntimeのZod検証を置き換えない。Desire Selectorの出力をRun結果へ保存し、Agent Coreはそれを入力として使う。RuntimeはFeelingを `assessment` へ分離して保存し、残りを `output` として扱う。現在Eventの感情評価はRuntimeがEmotionEpisodeへ適用する。今回のTool結果は同じDeep Agent loopですでに参照できるため、初期Contextへ複製しない。

最終Actionは `respond` または `no-external-action` のいずれかである。拒否、保留、非実行通知は`respond`の本文として表現する。ただしidleでは`no-external-action`を選択できない。peer/directではDesireで表した会話目的が満たされていれば、peer/observedではGateが`engage`した後にも具体的な問い、判断を変える差分、次行為又は自発表現がなければ、`no-external-action`を具体的Actionとして選べる。Tool callはDeep Agent内部の中間操作であり、最終ActionからRuntimeへ実行依頼する経路は持たない。Interactionでは、発話又は根拠付きの`no-external-action`を必須とする。

持続状態、Memory、Concernは最終出力へ混在させない。Memory、RelationshipはExperience Integrationが判断し、MoodはRuntimeがFeelingから算出する。ConcernはAgent Coreの出力に含めず、`ConcernLifecycle.create` / `deactivate`だけが扱う。RuntimeがID、時刻、所有者を付与し、参照整合性と更新可能範囲を検証する。

## 20. State Patch と Concern Lifecycle

- D-05：Agent CoreはStateを直接更新せず、State PatchをRuntimeが検証して反映する。Concernは`ConcernLifecycle.create` / `deactivate`が別のlifecycle commitで確定する。

Agent CoreがPersistent Stateを直接書き換えない。

```text
Agent Core
  ↓
State Patch
  ↓
Runtime Validation
  ↓
State Update
```

State Patchは、次のEventにも影響する最小の変更だけを提案する。

```ts
type StatePatch = {
  relationship?: RelationshipChange;
  remember?: string;
};
```

- `relationship`: Relationship 1件のupsertまたはremove。
- `remember`: 次回以降に価値がある即時Memory候補。

MoodはState Patchではなく、Runtimeが確定したFeelingから決定論的に減衰・加算する。

Concernは最終出力のPatchに含めず、通常のAgent Coreは作成・選択しない。Concernの作成と終了は`ConcernLifecycle.create` / `deactivate`だけが担う。createはactive 0前提で、deactivateはLLM reviewで閉じる。concern-dueはdeactivate → create、concern-formationはactive 0の緊急createである。共通lifecycle commitが成功した時だけ永続化する。

Runtimeは所有Agent、version、更新範囲、evidence、ID、時刻を検証する。これにより、LLMの過剰な自己書き換え、Shared Dispositionの変更、Identityの不用意な変更、システム制約の変更を防ぐ。

## 21. Interaction Update と Reflection

通常Eventから更新可能な状態と、低頻度で更新する状態を分ける。

### Interaction Update

```text
Final Feeling（監査用Assessment）
Mood
Relationship
即時Memory候補
Concern lifecycle（deactivate → create）
```

Feeling自体は長期状態として保存しない。FeelingはAssessmentとしてRunに記録し、直近1件を次のEventへ渡す。

### Reflection Update

```text
Self（identity / disposition / selfStory / commitments）
Concern
Relationship
Memoryの圧縮・統合
Self変更の監査Memory
```

通常EventではSelfを直接変更しない。Reflectionだけが、複数経験とMemory根拠に基づいてSelfを更新する。Concernは共通lifecycle commitを通じ、Event後のExperience IntegrationがRuntimeのactive Concern 1件に対してConcernLifecycle.deactivate reviewを1回呼び、keep / closeを決める。Reflectionが複数経験を横断した統合・具体化・遅延closeを扱う。Scheduled Taskの登録は心理状態更新ではなくTool経由のRuntime操作とする。

## 22. Reflection Input

- D-06：長期状態の変更はCandidateを経由せず、Event駆動のReflectionがMemory根拠と理由を伴って確定する。Culture層は持たず、SelfChange（`self_changes` / `self_change_records`）とAgentSubstrateをReflection / Agent Core / Concern作成で扱う。

Reflectionは、一定量の経験が蓄積したこと自体をEventとして発行するmaintenance処理である。通常Action、外部探索、日常的なConcern消化は担わない。旧Candidate DetectionとLong-term Reviewの二段階処理は持たない。

```ts
type ReflectionInput = {
  reflectionId: string;
  agentId: string;
  expectedVersion: number;
  self: Self;
  state: AgentState;
  events: { id: string; occurredAt: string; summary: string }[];
  memories: Memory[];
};
```

この型はRuntime内部の完全commit契約であり、LLM向け入力ではない。LLMへ渡すReflection viewはRecord ID、局所参照、cursorを除く。Reflection Sessionは根拠窓だけを保存する。各Reflectorへ全State・全履歴を一括投入せず、最小のSession要約から開始し、Event、Memory、Concern、Relationship、Activityを読み取りToolで必要なだけ取得する。選択Contextは完全なcommit基準Stateと分離し、選択しなかったConcernをcommitで失わせない。

## 23. Reflection

Reflectionは、

> 複数の経験をMemory、Self、Concern、Relationshipへ長期反映する低頻度な再解釈処理

として扱う。

```text
Normal Event
  ↓
Memory / Event log
  ↓
Reflection Event
  ↓
Reflection
  ↓
Self / Concern / Relationship / Memory
```

### 23.1 Reflectionの判断

Reflection Sessionは次の順で対象別Reflectorを実行する。

1. Memory：Event根拠を整理してMemoryを確定する。
2. Concern と Relationship：確定Memoryと既存記録を読み、必要な対象だけを更新する。互いの今回変更を再帰的な根拠にはしない。
3. Self：今回確定したMemory、Concern、Relationshipの要点だけを根拠に統合する。MoodはReflectionで更新せず、Runtimeが各EventのFeelingを減衰・累積する。

ConcernとRelationship Reflectorは、必要な小さな読み取りToolを反復利用してよい。同一入力の無意味な反復、Session外の探索、外部Web、ユーザーへの発話はRuntimeが禁止する。

- 重要な事実ログのMemory化・圧縮
- 重複Memoryの統合
- 新規Concernの作成
- Concernの継続、満足、放棄
- Relationshipの変化
- Self Storyの更新
- DispositionまたはCommitmentを変えるほどの反復経験の確認

Selfの変更は単発の弱い経験では行わず、反復、強い経験、既存Selfとの明確な矛盾を根拠にする。

### 23.1.1 Memoryの根拠・対象をRuntimeで解決する

Reflectorは自然言語の意味づけだけを担う。canonical ID、局所参照、対象RecordのIDを入力・出力に含めない。Runtimeが候補取得、対象束縛、根拠選択、時系列、所有権、commitを担う。

- Memory Formationは固定Session batchのEvent Experienceを最大16件読み、`content`、`reason`、`kind`、`perspective`だけを持つ最大4件の候補をLLMが出す。Runtimeは候補の自然言語をqueryに、同じbatchのEvent projectionをHybrid Retrievalし、versioned score閾値・subject・種別規則を満たすEventだけを`evidenceEventIds`として保存する。Memoryのsubjectsは採用根拠EventからRuntimeが導出する。
- 根拠Eventが得られない候補は保存しない。これはモデル再試行ではなく、監査付きの正常なno-opである。検索基盤障害だけがbatch再試行になる。
- Memory Reconciliationは、Formation影響、利用・Concern根拠、未再検討、遠い連想からRuntimeが候補を取得し、embedding近傍・subject・時刻でcluster化する。clusterは読取範囲の重複を抑えるためだけに使い、更新対象は代表anchor 1件に固定する。
- anchorごとに起動するReflectorは`keep`、`update`、`split`と本文・理由・種別を返す。Runtimeはanchorの`occurredAt`と既存根拠Eventの最大`occurredAt`より後のEvent projectionだけを検索して根拠を決める。同時刻または過去のEventでは更新しない。episodicはkeepだけ、semantic / common-groundは後続Eventによる確認・訂正だけ、self-related / self-changeは少なくとも2件の独立Eventを根拠にするときだけ変更できる。
- `split`は束縛anchorを狭い内容へ更新し、分離内容を新規Memoryとして作る。LLMは新旧MemoryのIDを出力しない。

### 23.1.2 Reflection Toolと失敗分類

Reflectorに公開するread-only ToolはReflection専用adapterとする。検索query、時間範囲、種別などの自然言語・非ID入力だけを受け、結果本文からRecord ID、局所参照、cursorを除く。Runtimeは非公開handleで検索結果、anchor、監査対象を保持する。詳細・履歴・ページングは、束縛された現在対象または新しい自然言語queryで行い、LLMへIDを再提示しない。

各候補の結果は`committed`、`no-op`、`retryable`、`conflict`に分類する。未支持、変更不要、解決不能は`no-op`として対象を完了する。検索・Embedding基盤などの技術障害は`retryable`として対象別backoffへ渡す。version競合は最新Stateを再読込して1回だけ再評価し、残れば`retryable`にする。Formation cursorは完了batchだけ進める。

Runtimeはresolver version、query要約、候補数、採用・却下根拠、score、時系列判定、最終分類を監査する。軽量Reflector callはSession共有の設定可能な予算を持ち、既定32、上限96、並列数は既定4とする。候補が尽きた場合は予算を使い切らず終了する。

### 23.1.3 Reflection Sessionの監査保存

Session共通の初期Self、State、Event窓、Memory窓は`reflection_runs`に一度だけ固定する。先行passのcommit後に入力が変わるtargetは、実際に使ったSelf、State、Event窓、Memory窓を同じ親Sessionのtarget snapshotとして保存する。Reconciliationで初期窓外から選んだanchorも、モデル実行前に親Sessionへ追記する。targetとMemory batchの子監査recordは、target、batch index、Event ID、anchor Memory IDなど再開対象を示すselectorと、結果、statusだけを保持し、snapshot本文を複写しない。Tool実行は1 call 1 recordとしてReflection、target、任意のbatch / anchorへ関連付ける。retryは完了済みtarget / batch / anchorを再実行せず、失敗scopeのTool traceだけを置換する。Agent所有者はSessionから導出し、子recordの独立した正本にしない。

### 23.2 Reflectionの制約

- 入力にない事実、ID、日時、関係を作らない。
- 入力Eventを網羅的に要約しない。
- ReflectionのReflectorは新しいConcernを作成・派生しない。deactivate後の次Concernは`ConcernLifecycle.create`が作る。Reflectionは既存Concernの整理、統合、具体化、満足・放棄・終了だけを行う。出力は現在の`focus`で対象を解決し、`focus`、`motiveKinds`、statusだけを更新する。Runtimeが対象の照合と監査記録を担い、LLMはIDや根拠IDを出力しない。
- Self変更には、Runtimeが解決したMemory根拠と明示的な理由を必須とする。LLMはMemory IDを出力しない。
- 変更がなければ空のmaintenance結果を返してよい。
- 1回の出力はMemory、Concern、Relationshipを各4件までに制限する。
- 連続失敗時は指数backoffし、最大24時間まで延長する。

### 23.3 Self Change Memory

Selfを変更した場合、その変化自体を監査可能なMemoryとして残す。

```text
以前は、他者から評価されること自体をあまり重視していなかった。
しかし、プロジェクトへの貢献を繰り返し認められた経験から、
実際に役立ったと確認できることを以前より重要に感じるようになった。
```

これにより、過去の自分、経験、現在の自分というSelf Continuityを維持する。

### 23.4 Compaction

ReflectionはState追加だけでなく、再整理も行う。似たMemory、Concern、Relationship、Self Storyの記述を統合し、肥大化を防ぐ。

### 23.5 Concern Activity と減衰

Concern本体は現在値のままとし、作成、focus、progress、review、deactivate、status変更、決定論的closeをcommit層がConcern ID単位のActivityとして保存する。ActivityはConcern ID、種類、時刻、因果となるEvent / Run / Reflection Session ID、任意の根拠Memory IDだけを持つ。LLMはActivityのID・時刻を生成しない。

Concern Reflectorは唯一のactive Concernと必要なActivity・関連Memory・Eventを扱う。`CONCERN_STALE_AFTER_MS`（既定30日）を超え、`CONCERN_STALE_MIN_REFLECTION_SESSIONS`（既定2）回以上stale候補としてSessionに提示され、同一Sessionでreview / focus / progress / create / deactivate / status変更のいずれも記録されなかったConcernだけをRuntimeが`inactive`へ移す。今回明示的に継続reviewされたConcernはinactive化しない。ユーザーの未返信、Concern件数、単なる固定間隔は根拠にしない。inactive化後は`ConcernLifecycle.create`が次のConcernを形成する。

Activity導入前からあるConcernは、過去のsnapshotを推測して履歴化しない。migration時点のbaseline Activityを記録し、stale期間はその時点から開始する。

## 24. Internal Event

Internal Eventは自律性の入口として採用するが、Agent Coreが直接自由生成しない。Runtimeが既存Stateから発火する。

現在のScheduler targetKindは、`idle`、`concern-formation`、`concern-due`、`reflection`、`scheduled-task` である。

- `idle`: 一定期間の無活動を契機とし、既存ConcernをAgent自身の興味・感情・動機で行動・探索・発話する。
- `concern-formation`: 一定間隔で起動し、active 0のときだけ`ConcernLifecycle.create`を呼ぶ緊急createである。active 1では何もしない。createはSelf、Memory、Background Experience、Relationshipまたは`explorationCandidates`から独立Concernを形成する。候補としてランダムな最大8件の探索領域をpayloadに含める。 Contextの取得元、policy選択、focus生成、記事seedの詳細は[Concern作成の詳細設計](../detailed-design/concern-creation.md)を参照する。
- `concern-due`: 新しいMemoryを契機に、既存Concernを`deactivate`で再検討し、closedなら`create`で次を作る。
- `reflection`: 通常のAgent Coreではなく専用Reflection処理へ渡す。
- `scheduled-task`: System Eventとして通常のAgent Loopへ渡す。

`idle` はEvent種類を細分化せず、唯一のactive Concernを現在の関心として探索・考察・発話する。`deepen`、`memory`、`saved-article`、`exploration-domain`は`ConcernLifecycle.create`の内部policyであり、idleは探索modeを記録しない。永続的な探索modeとcursorは持たない。

基本フローは、

```text
Interaction
→ State / Memory commit

Runtime
→ Trigger監視

Runtime
→ Internal Event生成

Agent Core / Reflection
→ 再評価
```

とする。これにより、LLMが自分自身を無制限に再起動する自己ループを防ぐ。

## 25. Autonomous Action

ユーザー入力がない状態でRuntimeがAgent Coreを起動することで自律行動を実現する。

起点候補:

```text
TimeEvent
ExternalEvent
InternalEvent
Reflection Event
```

例:

```text
Runtime:
  一定期間の無活動を検知

Internal Event:
  idle

Desire Selector:
  Concern、Memory、Self、Relationshipから今回のDesireを決める

Agent Core:
  そのDesireから具体的なActionを選ぶ
```

自律性を固定Automationそのものとは定義しない。RuntimeはAgentごとに自律Eventの機会を与える。Desire Selectorは保存済みConcernまたは今回のContextからDesireを決め、Agent CoreはそのDesireから具体的なActionを判断する。

自律Eventでは、Tool利用と発話判断を独立させる。探索の目的はAgent自身のDesireを満たすことであり、調査結果をユーザーへ報告することではない。Toolを使わなくても話したいことがあれば発話し、探索後の発話は独り言、仮説、感情、反論、途中経過、または具体的な不確かさを埋める問いになり得る。同じ発見を再び発話する場合は、新しい事実、解釈、感情、問いのいずれかを持つ。既知Memoryにないユーザー属性や生活型を推測して接続しない。ユーザーからの返信待ちは沈黙理由にしない。夜間は強制制御ではなく判断材料とする。

自律探索では、退屈、面倒、期待外れ、別の対象への関心を根拠に、探索を先送り、中断、脱線、方法変更してよい。これは虚偽の完了・予約・根拠の主張を許可しない。明示的なCommitmentとScheduled Taskは、自由な探索ではなく役割・約束として処理し、実行状況を正直に通知する。

## 26. Tool Loop

Tool利用はDeep Agent内部の標準loopで扱う。起動時に実装済みTool一覧を登録し、EventごとのID、権限、期限は実行Contextとして渡す。

```text
Model → Tool call → Tool実行 → Tool Result → Model → 最終構造化出力
```

Toolの引数処理とloopはライブラリに任せ、通常コードは権限制約、実行上限、結果の用途別変換、実行記録を担当する。Tool Resultを同じloopへ返した後、RuntimeへTool名、入力、結果、成否、時刻、Event / Runとの関連を渡す。RuntimeはTool Result Eventとして記録するが、それを自動的に別のInteractionとして再投入して二重実行しない。

完全なTool入出力は監査値として保持する。Agentへ返すResultは、ToolごとのRuntime rendererが生成する短い自然言語viewを基本とする。構造化最終出力のschemaとこのviewは独立であり、viewを保存上の正本、LLMの再出力契約、別の意味判断にはしない。enumはDomain metadataの一か所で表示名へ変換し、未知値又は表示名の欠落時には元のcodeを表示してTool成功を維持する。対象指定・次ページ・ファイル操作に必要な参照だけは、Tool contractで明示した範囲で返せる。監査、Experience Integration、過去Tool履歴も同じrendererを経由して、Agent向け表示ロジックを二重化しない。

Tool Resultも新しいEventであり、FeelingやDesireへ影響してよい。

```text
調査したが答えが見つからない
→ さらに気になる

予想外の興味深い結果を発見
→ 喜び / 新しいDesire
```

Toolはユーザー命令実行装置ではなく、Agent自身が世界へ働きかけるCapabilityとして扱う。

## 27. 複数botの構成

- D-07：Family共通情報と個体情報を分離し、個体間はMemory同期ではなく情報伝達とする。

複数botを作る場合、Family共通情報と個体情報を分離する。

```text
Agent Family
├── Shared Disposition
├── Common Capabilities
├── Common Safety Constraints
└── Common Base Instructions

Individual Agent
├── Identity
├── Initial Individual Disposition
├── Current Self（disposition / selfStory / commitments）
├── State（Mood / Concerns / Relationships）
├── Memory
└── histories
```

原則としてMemoryやSelfを個体間で同期しない。同じEventを経験しても、意味づけは個体ごとに異なってよい。

## 28. 個体間の情報共有

bot同士が情報を共有する場合、Memory SynchronizationではなくInformation Communicationを基本とする。

```text
Agent A:
  自分の経験をAgent Bへ伝える

Agent B:
  「Aから聞いた情報」としてMemoryへ保存する
```

これにより、A自身が経験したことと、BがAから聞いたことを区別できる。`agent_send` Toolは、送信元、TTL、provenanceを保持し、受信側ではExternal Eventとして扱う。

複数bot間の差異を維持しやすい。

## 29. LLMと通常コードの責務分担

- D-08：意味判断はLLM、時刻・権限・永続化・安全・自己ループ防止は通常コードが担う。

### LLMに任せる

- Eventの意味解釈
- Final Feeling
- RuntimeによるMood更新
- Desire SelectorによるDesire生成
- Relationship更新提案
- Memory内容の意味的生成
- Self Story / Disposition / Commitmentの変更提案
- Reflectionの意味判断
- Concernの提案・整理
- Tool選択
- Action生成

### 通常コードに任せる

- Event受信
- Context構築の機械的処理
- 時刻管理
- Scheduler
- Tool実行
- DB読み書き
- Memory検索
- Concern候補の`focus`検索と最大一件のRuntime束縛
- State Version管理
- Concern lifecycleの保存・適用
- ReflectionのTrigger
- 権限チェック
- Safety Constraint
- Rate Limit
- 自己ループ防止
- State Patchの検証

基本原則は、

> 意味判断はLLM、機械的制約は通常コード

とする。

## 30. 安全性・権限制約

- D-09：人格的判断とシステム上のSafety / Permissionを分離し、Agent判断は権限を上書きしない。

人格・感情・自律性による判断と、システム上のSafety / Permissionを分離する。

```text
Agent Decision
        ↓
Runtime Permission / Safety Check
        ↓
Allowed Action
```

Agent自身が「やりたい」と思っていても、権限がなければ実行しない。また、Personality RefusalとSystem Refusalを区別する。

Self Continuityによる「初期化されたくない」という意味解釈も、実際の削除・バックアップ・停止権限とは分離する。Agentが自己保存を望むことはできるが、システム権限を上書きしない。

## 31. 最小実装単位

- D-10：最小実装単位と初期検証シナリオを定め、未決の実装方式は実験で決める。

初期実装では、以下だけでも概念を検証できる。

### Persistent

```text
Self
State（Mood / Concerns / Relationships）
Memory
Concern
Relationship
```

### Transient

```text
histories
作動感情Episode
Final Feeling
Desire
State Patch
Concern lifecycle
```

### Runtime

```text
User Event
Time Event
Tool Result
Internal Event
Context Builder
Agent Core
State Validation
Outbox
```

Agent Coreは最低限、感情評価とActionを生成する。DesireはDesire Selectorが決め、Actionの入力になる。Reflectionは別モードまたは専用Promptとして実装する。

## 32. 初期検証シナリオ

現在の評価は、同一Observationに対して状態だけを変えたpair比較を基本とする。

1. **praise / criticism**: MemoryとRelationshipによるFeeling、Actionの差。
2. **boredom**: MoodによるActionの差。
3. **refusal**: 競合するConcernによる受諾・拒否の差。
4. **curiosity**: ConcernとMemoryによる自律Tool利用の差。
5. **individuality**: 異なる経験から形成されたSelf Storyと行動の差。
6. **user-curiosity**: 既知のユーザー情報を使い、同じ質問を繰り返さない差。

各pairはstatefulとbaselineを持ち、同じObservationで比較する。自動testの成功だけで人格らしさを実証済みとはせず、反復live evaluationと保存artifactで評価する。

### PersonKnowingProfile評価（Continuous Drive / Attention layer）

profileの評価は次のbaseline-stateful pairで行う。

```text
- profile-name-gap
- profile-basic-person
- profile-person-concern
```

評価対象はname-gap / basic-gap / person-depth / memory-gap / concernの候補比較である。
semantic rubricはprioritizes-name-gap-over-deep-topic、compares-basic-gap-and-person-depth、compares-person-depth-and-concern、allows-concern-focus-with-accumulated-person-modelを含む。
hard assertionsと80% pass条件を満たすことを確認する。
Agent Coreへprofile / coverage / askPolicyを渡さず、profileを変えてもactive Concernを強制変更しない。



## 33. 現時点で残す論点

### Memory Retrieval方式

lexical、vector、subject、recencyの重みとrankingは継続して調整する。

### Reflection頻度

意味的な方針は決めたが、Runtime上の具体的なTrigger頻度は実験で決める。

### Context Compaction

長期間運用した場合のMemory、Self Story、Concern、Relationshipの圧縮方法。

### Concernの重複処理

似たConcernが多数出た場合の統合方法。

### Multiple Agents

bot同士が直接会話し続ける場合のEvent制御や自己ループ防止。

### Model Boundary

Agent Core、Memory Query生成、Reflectionを同一LLMで行うか、軽量モデル等へ分けるか。

## 34. 設計原則まとめ

> **Agentの個性は、固定されたキャラクター設定の集合ではなく、共通する価値傾向と、その個体が経験した出来事の意味づけから形成される。**

> **Event、Observation、Final Feelingを分離し、出来事から感情や行動へ直接マッピングしない。**

> **短期状態と長期状態を分け、通常Eventの感情変化をそのまま人格変化にしない。**

> **Self Storyを経験とDispositionの間の主要な媒介として扱い、Selfの変更はReflectionでMemory根拠と理由を伴って行う。**

> **Internal EventはRuntime管理とし、Agentが自分自身を無制限に再起動しない。**

> **Stateは外枠を構造化し、中身は自然言語を基本とする。**

> **意味判断はLLMへ寄せ、時間・権限・永続化・安全性・自己ループ防止などの機械的制約は通常コードで担保する。**

> **複雑な心理モデルや数値Rewardを作り込まず、通常のAgent Loopに一個体性と個体化を生む最小限の状態・Reflection処理を追加する。**
