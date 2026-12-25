# Debug UI 設計

この文書は、Debug UI の目標設計である。現行実装はこの設計の一部だけを実装している。未実装の差分は[実装状況](#9-実装状況)に記録する。

## 1. 目的

Debug UI は、Agent の Event 処理を**読み取り専用**で観測するための運用 UI である。

目的:

- どの Event が、どの入力で、どのように処理されたかを追う
- 各層が何を入力し、何を判断し、何を出力したかを一続きで確認する
- Agent Core の判断と、その結果としての State / Concern / Memory の変化を分けて確認する
- commit 後の配送・Experience Integration・予測・派生 Event を確認する
- Conversation の status、root、counter、再開判断を確認する
- 不具合時に、どの処理段階で何が起きたかを特定する
- 確認が必要な Event や、処理の変化した Event へ短時間で移動する

非目的:

- Agent の状態を更新する
- Agent Core を再実行する
- モデルの内部思考や prompt 全文を表示する
- 過去の Event を再構成・backfill する
- 本番の制御・承認・手動介入を行う

### 1.1 ページが答える問い

| ページ | 答える問い |
|---|---|
| Agent 選択 | どの Agent を見るか |
| Event Timeline | 何が起きていて、どれを調べるべきか |
| Event 詳細 | この Event で各層は何を判断し、何を変えたか。どこで失敗したか |
| Conversations | どのメッセージと会話が、この処理につながったか |
| State | Agent は今何を気にし、知り、どう振る舞うか。どの Event で変わったか |
| Metrics | 期間全体の傾向はどうで、どの条件の Event を見ればよいか |
| 要確認 | 今、どの失敗・記録漏れ・停滞を確認すべきか |
| Compare | 似た Event の判断と結果のどこが違うか |

## 2. 基本原則

- **結論から読む**。最初に結果と例外を見せ、その後に理由、最後に証拠を置く。
- **層の入出力を明示する**。Event 詳細では、各層について「入力」「判断」「出力」を同じ形式で示す。
- **判断の責任を越えない**。Gate は処理経路、Desire Selector は方針、Agent Core は実行を決める。後段が上流の判断を再評価したように見せない。
- 1 画面は 1 つの問いに答える。画面の目的と逆の情報を同じ主役にしない。
- 読み取り専用。GET 以外は 405。
- Debug UI は `Pool` / `PoolClient` を直接受け取らない。
- データ取得は `DebugUiRepository` の read-only query に限定する。
- browser へ返す値は HTML escape する。
- `Cache-Control: no-store`。
- secret、prompt 全文、内部思考、Tool の生入出力全文は表示しない。
- 表示できない情報を「なし」に混ぜない。未実行、対象外、記録なしを区別する。
- 人間が読めるラベルを先にし、ID や API field 名は監査用に副次表示する。
- 検索・フィルタ・期間・表示密度は URL に残す。reload、back、共有で同じ画面へ戻れるようにする。

## 3. 構成

```text
Browser
  │ GET only
  ▼
Debug UI HTTP server
  │
  ▼
DebugUiRepository
  │ read-only SELECT
  ▼
PostgreSQL (app schema)
```

### 3.1 HTTP API

| Method | Path | 内容 |
|---|---|---|
| GET | `/` | Agent選択のHTML |
| GET | `/agents/**` | 共通shellのHTML |
| GET | `/api/agents` | Agent 一覧 |
| GET | `/api/agents/:agentId` | Agent overview |
| GET | `/api/agents/:agentId/metrics` | SQL 集計指標 |
| GET | `/api/agents/:agentId/events` | Event 一覧 |
| GET | `/api/agents/:agentId/events/:eventId` | Event 詳細 |
| GET | `/api/agents/:agentId/runs` | Run 一覧 |
| GET | `/api/agents/:agentId/runs/:runId` | Run 詳細 |
| GET | `/api/agents/:agentId/memories` | Memory 一覧 |
| GET | `/api/agents/:agentId/predictions` | Prediction |
| GET | `/api/agents/:agentId/memory-updates` | Memory mutation |
| GET | `/api/agents/:agentId/trace-gaps` | Event trace 外の更新 |
| GET | `/api/agents/:agentId/background-experiences` | Background Experience |
| GET | `/api/agents/:agentId/g3` | G3 task |

- `limit`は省略または不正値なら50。Eventは最大500件、その他は最大100件を返す。
- `days`は省略または不正値なら30。1〜365に丸める。
- 未知のAgentのoverview・metrics、未知のEvent・Run詳細は404。一覧APIは未知のAgentでも空配列を返す。
- query例外は500とJSON error。
- 現在のUIが直接呼ぶAPIは`/api/agents`、`/api/agents/:agentId`、`events?limit=500`、`events/:eventId`、`metrics?days=`だけである。
- `runs`、`memories`、`background-experiences`、`trace-gaps`の専用APIは画面から呼ばれていない。
- `predictions`、`memory-updates`、`g3`の専用APIも画面からは呼ばれていない。ただし、Event詳細はEvent traceに含まれるprediction / predictionEvaluation / G3 task / memoryMutationを表示する。
- 要確認ビューと比較ビューに必要なread APIは、実装時にこの節へ追加する。既存APIで合成できるものは新設しない。

#### 設計上追加が必要な取得

- Metricsの前期間差: 現在の`/metrics?days=`は1期間の値だけを返す。前期間の同じ集計を返すqueryまたはresponseが必要
- Event詳細の関連Event: 同じcorrelation、causation、Conversation、派生Eventの一覧は現在のEvent traceにない。Event詳細APIまたは専用read APIが必要
- Stateの値から変化元Eventへのリンク: 現在のoverviewは値を変えたEventの参照を返さない。値ごとのprovenanceが必要
- 要確認ビュー: 失敗、配送失敗、trace gap、停滞などを横断する一覧APIが必要
- Peer Initiation Gateの判断: 現在は判断記録を保存していない。表示するなら監査記録の追加が必要

### 3.2 データ所有

Debug UI は対象 Agent のデータだけを表示する。
Agent 所有の Event、Run、State、Memory、Conversation を、`agent_id` 条件付きで取得する。

## 4. 共通シェル

### 4.1 ページとルーティング

| Path | 画面 |
|---|---|
| `/` | Agent 選択 |
| `/agents/:agentId` | Event Timeline |
| `/agents/:agentId/timeline` | Event Timeline |
| `/agents/:agentId/events/:eventId` | Event 詳細 |
| `/agents/:agentId/conversations` | Conversations |
| `/agents/:agentId/state` | State |
| `/agents/:agentId/metrics` | Metrics |
| `/agents/:agentId/findings` | 要確認 |
| `/agents/:agentId/compare?left=:eventId&right=:eventId` | Compare |

- `/agents/:agentId`はtimelineとして扱う。
- History APIを使い、back / forwardとreloadで同じ画面へ戻る。
- Event詳細はTimelineの行、要確認の項目、Conversation Tree、関連Event、Stateの変化元リンクから開く。
- すべての画面は同じHTML shellを使う。
- CompareはTimelineの「比較に追加」またはEvent詳細のリンクから開く。URLに2つのEvent IDを持つ。

### 4.2 ヘッダー

- Agent選択: `/api/agents`のAgent IDを選択肢に表示する。変更するとtimelineへ移動する。
- ナビゲーション: Agent選択後にTimeline / 要確認 / Conversations / State / Metricsを表示する。
- 要確認には、取得できる場合だけ未解決件数のbadgeを付ける。
- 更新: 画面の取得データを読み直す。
- status: 読み込み中と読み込み失敗を表示する。データの最終更新時刻は、その時刻を取得できる画面だけに表示する。

### 4.3 情報の読み方：結論 → 理由 → 証拠

| 層 | 目的 | 置く場所 |
|---|---|---|
| 結論 | 何が起きたか、失敗したか | ページ上部、`result`要約 |
| 理由 | 何を入力し、何を判断し、何を出力したか | 処理フロー、判断サマリ |
| 証拠 | 元の値、文、ID、raw JSON | 各パネルの「詳細を表示」 |

- 最初の画面にraw JSONを置かない。
- 結論はbadge・1行要約・変化件数で示す。
- 理由は、層ごとの「入力 → 判断 → 出力」で示す。
- raw JSONは各パネルの「詳細を表示」にだけ置く。
- 1つのパネルに異なる層の判断を混ぜない。

### 4.4 値の表示と状態語

- 値がない場合は`—`、空の集合は「なし」と表示する。
- 処理していないことと、記録がないことを区別する。

| 表示 | 意味 |
|---|---|
| 未実行 | このEventの経路では、その層を呼んでいない |
| 対象外 | そのEvent種別・経路では、その判断を持たない |
| 記録なし | 層は実行されたはずだが、保存された判断記録がない |
| なし | 層は実行され、候補・結果・変化が0件 |
| 失敗 | 層または後処理がfailureReasonを返した |

- 時刻はAsia/Tokyoの`YYYY/MM/DD HH:mm:ss JST`で表示する。
- 欠損値やHTMLをそのまま埋め込まず、HTML escapeする。
- coverageは3桁、スコアは3桁、Metricsの平均値は1桁、gap baseは2桁で表示する。
- 画面の初期表示は「読み込み中…」、失敗時はErrorパネルとstatusのエラー文で示す。

### 4.5 用語とラベル

- UIの主ラベルは日本語にする。コード識別子は副次情報として同じ行か詳細に残す。
- 主な対応:

| codeでの名前 | UIの主ラベル |
|---|---|
| Desire | 今回の望み |
| DesirePolicy | 望みの実行方針 |
| expressionPolicy | 感情・社会性の表現方針 |
| currentConcern | 現在の関心 |
| attentionCandidates | 注意候補 |
| emotionEpisodes | 感情Episode |
| personKnowingProfile | 人物知識プロファイル |
| Focused concerns | 今回注目した関心 |
| Post failures | 事後処理の失敗 |

- `Desire Selector`、`Agent Core`、`Observation Gate`などの層名は固有名として残す。
- 略語・項目には初回だけ短い説明、または共通の用語ヘルプを付ける。
- 「selected」を「選択済み」、「focused」を「今回注目」と読み替えられるようにし、同じ概念を別語で呼ばない。

### 4.6 URL state

- Timeline: `q`、`kind`、`status`、`from`、`to`、`anomaly`、`density`
- Conversations: `q`、`status`、`page`
- Metrics: `days`
- Compare: `left`、`right`
- Event詳細のStep: `#step-1`〜`#step-5`
- URLを変えたら、reloadとbackでも同じ検索・フィルタ・期間・密度へ戻る。
- URLの変更はブラウザの履歴を壊さないよう、検索入力は確定時、フィルタ変更時は即時に反映する。
- 共有用URLに秘密情報を追加しない。

## 5. Event 詳細と処理フロー

Event詳細の中心は、「このEventで、各層が何を入力し、何を判断し、何を出力したか」である。

### 5.1 処理フロー全体像

| Step | 層 | 入力 | 判断すること | 出力 / 次の層へ |
|---|---|---|---|---|
| 1 Event 発生 | Eventの生成元（Scheduler / Runtime） | source、occurredAt、payload、correlation / causation、agentId、kind、targetKind | 判断なし。kindとtargetKindは生成元が決めた入力であり、この画面は受け取ったEventの役割を表示するだけ | Event台帳のEvent。kind、source、status、observation。表示用の目的・理由・対象はその値から作る |
| 2 Gate / Conversation | Observation Gate、Idle Conversation Gate、Peer Initiation Gate | Eventと観測内容、現在のSelf、Emotion、Concern、Relationship、最近の会話、候補Conversation / peer | このEventを通常処理へ進めるか。idleならignore / initiate / resumeのどれか。会話を開始するならどのpeerか | `observationGate`、`conversationRouteDecision`、Conversation候補。ignoreなら後続へ進まない |
| 3 Desire Selector | Desire Selector | Event、現在のConcern、histories、注意候補、Self、Relationship、感情Episodeの作動集合、人物知識、PredictionContext（応答前G1/G2とpre-response G3を含む） | 今回何を望むか（Desire）。実行方針（DesirePolicy）。感情と社会性による表れ方（expressionPolicy） | `Desire`、`DesirePolicy`、`expressionPolicy`。この3つをAgent Coreへ渡す |
| 4 Agent Core / Commit | Agent Core、Runtime | Event、Desire、DesirePolicy、expressionPolicy、histories、Self、実行制約、利用可能Tool、必要な状態をToolで取得した結果 | 方針の範囲で、Toolを使うか、Actionをrespond / no-external-actionのどちらにするか、本文・宛先をどうするか。Action後の感情評価 | Tool実行、Action、EmotionAssessment / EmotionResolution、Toolが作成したScheduled Task。Runtimeがcommitし、status、run、stateChanges、今回注目した関心、outboxを確定する |
| 5 Core後処理 | Experience Integration、ConcernLifecycle、PredictionLoop / G3、配送 | commit済みのEvent、Action、Assessment、Run結果 | 経験をどうMemory・Relationshipへ適用するか。Concernをreviewed(direction=keep) / deactivated / created / derivedのどれにするか。応答後のG1/G2予測・評価とpost-response G3、配送を進めるか | Memory mutation、Relationship更新、Concern activity、outbox、派生Event、応答後のprediction / evaluation、G3 task |

- 適用されるGateだけを実行する。該当しないGateは「未実行」または「対象外」と表示する。
- 各層は、上流が決めた値を再評価しない。
  - Gateは経路を決め、DesireやActionを決めない。
  - Desire Selectorは方針を決め、最終Actionや本文を決めない。
  - Agent Coreは方針の範囲で実行し、Desire / DesirePolicy / expressionPolicyを再評価しない。
  - Core後処理はこのEventのActionを再判定せず、後続の状態と処理を確定する。
- 「入力」は、その層が判断に使えた入力である。保存済みの入力に加え、UIが既存データから導出する表示用の分類（relationshipKnowledgeなど）は、保存された入力と区別して示す。完全な内容は「詳細を表示」に置く。
- 「判断」は、その層が決めた結果である。後段の値と混ぜない。
- 「出力」は、次の層へ渡した値と、永続化された副作用に分けて示す。

### 5.2 Event 詳細の上部

#### Eventの結論ヘッダー

Event詳細の先頭には、次の順で置く。

1. **状態** — 完了 / 失敗 / 無視 / 処理中 / Runなし
2. **Action** — respond / no-external-action / Runtime専用分岐の合成Action / なし
3. **主な変化** — stateChanges、memoryMutations、outbox、Concern lifecycle、派生Event、予測の件数。すべて取得でき、0件なら「変化なし」。層が未実行または記録なしの場合は、0件とせずその状態を表示する
4. **要確認** — failureReason、入力断面なし、Runtime専用分岐、事後処理の失敗
5. **概要** — Eventの1行要約
6. **メタ情報** — 話者、処理担当、発生時刻、Event ID（コピー可能）

失敗・例外がある場合は、状態badgeと要確認を最初に表示し、詳細より上に固定する。

`概要`は「何が起きたか」の1文であり、`状態`や`Action`を繰り返さない。`主な変化`は件数と主要な1件だけを出し、全件はStep4 / Step5へ案内する。

#### 判断サマリ

結論ヘッダーの直下に、5段階を1行で要約する。

```text
Event → Gate: engage → Desire: verify / 確かめる → Action: respond → 後処理: Concern継続 / 配送1
```

- 各要素はStepへのリンクにする。
- 判断がないStepは「未実行」または「対象外」と表示する。
- 実行結果が失敗した層は、その位置を色とアイコンで強調する。
- この要約はヘッダーの詳細を置き換えない。詳細は各Stepで示す。

#### Step内の共通形式

各Stepは、次の3欄を同じ順で表示する。

1. **入力** — その層が参照した入力。保存済み入力と、UIが導出した表示用の分類は区別して示す。件数と代表値を先に示す
2. **判断** — その層が決めた値。判断の責任者を明示する
3. **出力** — 次へ渡した値、保存された結果、失敗

- Step見出しの横に、実行 / 未実行 / 対象外 / 失敗のbadgeを置く。
- 「入力 → 判断 → 出力」は横並びではなく、読み下しの順に上から下へ並べる。画面幅が広い場合だけ3列にする。
- 空のStepは見出しと1行の理由だけ残す。勝手に非表示にしない。
- すべてのパネルに「詳細を表示」を置き、raw JSONへ到達できるようにする。
- 詳細のJSONはそのStepの判断根拠に限定する。別の層の値を混ぜない。

### 5.3 Step 1: Event 発生（判断なし）

**この層の問い**: どんなEventが、どの経路で発生したか。

- **入力**: source、occurredAt、payload、correlation / causation、agentId、kind、targetKind
- **判断**: この段階に判断はない。kindとtargetKindは、SchedulerなどのEvent生成元が決めた入力である。Runtimeはその値を使って分岐するが、この画面の表示のために分類し直さない。
- **出力**: Event台帳のEvent。kind、source、status、observation
- **表示用の要約**: 「目的」はinternalKind / targetKindから作る説明文であり、Runtimeの判断結果ではない

パネル:

- **Eventの役割・Concern経路** — Event、目的、理由、対象
  - 目的は`internalKind`または`observation.content.targetKind`の値を日本語の説明へ対応付けた表示用の要約である
  - 理由は`observation.content.reason`、なければ概要
  - 対象は`observation.content.targetId`、なければ`—`
- **発火した Event** — Kind、発生時刻、Source、状態、概要

### 5.4 Step 2: Gate / Conversation

**この層の問い**: このEventを通常処理へ進めるか。idleなら、どの会話を始めるか・続けるか。

- **入力**: Eventと観測内容、現在のSelf、感情Episode、Concern、Relationship、最近の会話、候補Conversation、候補peer
- **判断**:
  - Observation Gate: `engage` / `ignore`
  - Idle Conversation Gate: `ignore` / `initiate` / `resume`
  - Peer Initiation Gate: 会話を始めるか、どのpeerか
- **出力**: 各Gateの判断、理由、model calls、retrieval count、peer、Conversation候補
- **進まない場合**: `ignore`なら後続のDesire Selector / Agent Coreは「未実行」と表示する。失敗も「未実行」と区別する。

パネル:

- **受信 / Observation Gate** — 判断badge、理由、model calls、retrieval count
- **Idle Conversation Gate** — 判断badge、peer、理由、model calls
- **Peer Initiation Gate** — 判断、peer、理由。記録がある場合だけ表示する

### 5.5 Step 3: Desire Selector

**この層の問い**: 今回は何を望み、どんな方針・表れ方で振る舞うか。

- **入力**:
  - Eventの概要
  - 現在のConcern（activeなConcernのfocusとmotiveKinds）
  - histories（件数と直近6件）
  - 注意候補（kind、label、score、reason）
  - 人物知識プロファイル（basic / breadth / depth / model）
  - Self（character、values、communicationStyle、boundaries）
  - Relationship（description）。関係知識の表示用分類`relationshipKnowledge`（limited / known）は、人物知識プロファイルからUIが導出するもので、保存された入力ではない
  - 感情Episodeの作動集合（件数と、最大5件の代表）
  - PredictionContext。direct messageではDesire Selectorの前に応答前G1/G2とpre-response G3を実行し、その結果も含む。前回の予測・評価・G3結果も参照する
- **判断**:
  - `Desire`: focusとintention。今回の対象と向き
  - `DesirePolicy`: intentionを実行する方針
  - `expressionPolicy`: tone、intensity、guidance。感情と社会性による表れ方
- **出力**: `Desire`、`DesirePolicy`、`expressionPolicy`
- **判断しないこと**: Actionのtype、本文、Tool利用。これらはAgent Coreが決める。
- **入力の見せ方**: 件数と代表値だけを要約し、全件は「詳細を表示」に置く。たとえば感情は「作動集合 5 / 全13」のように表示する。

パネル:

- **Desire Selector 入力** — 上記の入力を「何に使ったか」のグループで表示する
- **Desire Selector 出力** — 今回の望み、望みの実行方針、表現方針の3項目を必ず並べる
- 保存断面がない場合は、入力パネルを1つにまとめる。Desire Selector 出力は引き続き表示する
  - Runがない: 「このEventには Agent Run がありません。」
  - 旧RunでinputSnapshotがない: 「この履歴は入力スナップショット導入前です。」
  - その他: 「保存断面なし」

### 5.6 Step 4: Agent Core / Commit

**この層の問い**: 決められた方針で、実際に何をするか。その結果、何が確定したか。

- **入力**: Event、Desire、DesirePolicy、expressionPolicy、histories、Self、実行制約、利用可能Tool、必要な状態をToolで取得した結果
- **判断**:
  - どのToolを使うか
  - Actionを`respond`にするか`no-external-action`にするか
  - respondの本文と宛先、no-external-actionの理由
  - Actionの後に、どの感情を評価・解消するか
- **出力**: Tool実行、Action、EmotionAssessment / EmotionResolution、failureReason
- **Commitの出力**: Event status、Run ID、Outbox、stateChanges、今回注目した関心

`Desire`、`DesirePolicy`、`expressionPolicy`をAgent Coreが再評価したように表示しない。感情EpisodeやRelationshipも、ここで重み付けをやり直したように見せない。

パネル:

- **Agent Core 入力** — Desire、DesirePolicy、expressionPolicy、Eventの概要、histories件数。詳細は保存断面からUIが整形したAgent Core入力ビュー
- **Tool 実行** — Tool名、成功/失敗、結果の要約、Error。Tool実行がない場合は「Tool 実行なし」
- **Scheduled Task（このRunのToolが作成）** — instruction、status、executeAt
- **Agent Core 出力**
  - Emotions（emotionと強度）
  - Emotion resolutions（解消したemotion）
  - Action（respondはtype / content / recipient、no-external-actionはtype / reason）
  - failureReason（ある場合）
- **Commit（内部処理）**
  - Event status、Run ID、Outbox作成数、今回注目した関心件数
  - stateChangesの要約（target / operationの件数）
  - すべての値は「詳細を表示」でrawへ到達できる

### 5.7 Step 5: Core後処理

**この層の問い**: 何が変わり、次へ何が残るか。

- **入力**: commit済みのEvent、Action、Assessment、Run結果
- **判断・処理**:
  - Experience Integration: 経験をMemoryとRelationshipへどう適用するか
  - ConcernLifecycle: reviewed(direction=keep) / deactivated / created / derived
  - PredictionLoop / G3: 応答後のG1/G2予測・評価とpost-response G3
  - 配送: Outboxを配送する
  - 派生Eventを記録する
- **出力**: Memory mutation、Relationship更新、Concern activity、outbox、派生Event、応答後のprediction / evaluation、G3 task
- **この層がしないこと**: このEventのDesire、Action、本文を再判定しない

パネル:

- **Experience Integration** — 各runのstatus、Memory mutationのoperation別件数。詳細はexperienceIntegrationsとmemoryMutations
- **ConcernLifecycle結果** — keepReviewCount、Concern activity（kind、direction、focusまたはconcernId、reason）
- **配送** — Outboxごとのstatus、attempt、destination
- **派生 Event** — 派生Eventのkind、summary、status
- **予測 / G3** — predictions件数、predictionEvaluations件数、G3 task件数。G3 taskのphase、status、findings / hypotheses件数、failureReason

### 5.8 Agent Coreを通らないEvent

この5段階のStep3 / Step4は、Agent RuntimeがDesire SelectorとAgent Coreを通るEventを対象にする。次の経路では、通常の判断パネルを表示しない。

| 経路 | 実行される処理 | 画面 |
|---|---|---|
| `concern-formation` / `concern-due` のRuntime分岐 | RuntimeがConcernLifecycleを呼ぶ。Agent Coreは実行しない | Step3とStep4に「Runtime専用分岐」を表示する。入力、Runtimeが決めた処理、出力を「入力 → 判断 → 出力」の形式で示す |
| `memory-update` | RuntimeのMemoryUpdateHandlerがMemory更新だけを実行し、Agent Coreへ進まない | 入力と適用結果だけを表示する。Desire Selector / Agent Coreは対象外とする |
| `reflection` / `person-review` | SchedulerがReflection runtimeを直接呼び、Agent Runtimeの判断処理を通らない | この5段階のEvent詳細では扱わない。記録はStateのReflection / Reflector attemptsに表示する |

- 「未実行」「対象外」「失敗」を区別する。Agent Coreがないことを空白で示さない。
- Runtime専用分岐の入出力パネルは、通常のStepと同じ「入力 → 判断 → 出力」の順に置く。

### 5.9 関連Event

Event詳細の下部に「関連Event」を置く。

- 同じcorrelationに属するEvent
- `causationId`でつながるEvent
- 同じConversationに属するEvent
- このEventから派生したEvent
- 各項目は、関係（原因 / 結果 / 派生 / 同じConversation）、時刻、kind、概要を表示し、Event詳細へリンクする

関係の推測や並べ替えはRuntimeの保存値だけを使い、LLMに作らせない。既定は最新20件とし、全件は詳細で表示する。

## 6. ページ

### 6.1 Agent 選択（`/`）

パネル「Agent を選択」を表示する。説明文だけを表示し、Agentの集計やStateは表示しない。

ヘッダーのAgent選択からAgentを選ぶと、選んだAgentのtimelineへ移動する。

### 6.2 Event Timeline

パネル「Event Timeline」を表示する。

#### 目的と初期表示

- Eventは最大500件を取得し、フィルタは取得済み集合に適用する。
- 初期表示は「compact」で、結論を読むための4列にする。
- 5段階の処理フローをページ上部に置き、各Stepが何を判断するかを短く表示する。

#### フィルタ

- **検索**: Event ID、Run ID、correlation ID、話者、概要文。大文字小文字を区別しない部分一致。
- **Kind**: `all`とEvent kind / targetKind。kindでグループ化する。
- **Status**: `all`と表示status。
- **期間**: from / to。
- **異常のみ**: 失敗、processingのまま、Runなしなど、確認が必要なEventに限定する。無視は異常に含めず、Statusフィルタで見る。
- **密度**: compact / all。
- フィルタ後の件数 / 全件数を表示する。

#### compact 表示

1行を2段で表示する。

| 段 | 表示 |
|---|---|
| 主行 | 発生、Event、概要、状態 |
| 副行 | 話者、処理担当、Source、Conversation、Desire / Action |

- 主行は結論を読む4項目に限る。
- 副行はメタ情報として小さく表示し、主行の判定を邪魔しない。
- 状態はbadgeとアイコンと短い理由で示す。
- 失敗・無視・Runなしは、行全体ではなく状態セルで強調する。

#### all 表示

従来のすべての列を表示する。

| 列 | 表示 |
|---|---|
| 発生 | Eventの`occurredAt` |
| Event | Event kind。internal targetKindがあれば`kind / target` |
| 話者 | message-receivedとlegacy user-messageだけに表示する。`observation.content.peerName`、なければ`observation.actor.id`、なければ`—` |
| 処理担当 | そのEventを所有・処理する`agentId` |
| Source | `event.source` |
| 概要 | `observation.summary`。なければ`observation.content.reason`。なければ「要約なし」 |
| Desire / Action | Runの結果のDesire（focus / intention）とAction（type。respondならcontent先頭80文字） |
| Conversation | Conversation status。`active`または`inactive`のbadge。対象外は`—` |
| 状態 | 後述の表示status |

#### 操作

- 行クリックでそのEventの詳細へ移動する。
- 行に「比較に追加」を置ける。2件選ぶとCompareへ移動する。
- 一覧のページングはなく、直近500件より前は表示しない。
- kindとstatusのフィルタはクライアント側で行う。件数が多い場合も、現在の取得範囲を明記する。

### 6.3 Event 詳細

処理フローと各Stepの表示は[5. Event 詳細と処理フロー](#5-event-詳細と処理フロー)を正とする。

- 上部は「Eventの結論ヘッダー」「判断サマリ」「Stepナビ」の順に表示する。
- Stepナビは画面に追従させ、現在のStepを示す。
- 前後Eventへの移動は、現在のtimelineの取得順に従う。フィルタ状態はURLから復元する。
- パネルはStepごとにまとめ、別Stepの入力を混ぜない。
- raw JSONは各パネルの「詳細を表示」に置く。

### 6.4 Conversations（`/agents/:agentId/conversations`）

`GET /api/agents/:agentId`のoverviewだけを使う。Conversationsの総数などは、overviewが返す最大100件のConversationを対象にする。

#### Conversations

- 総数
- active Conversation（bot-bot）
- active user-bot
- active other
- inactive
- 詳細はconversations

#### Conversation Tree

- `message_relations`の返信edgeをたどり、メッセージ単位のnodeでツリーを作る
- 同じexternal messageはAgentごとに複数nodeにせず、メッセージのnodeへ処理記録を集約する
- 1ページ10スレッド。前ページ、次ページ、ページ番号、thread総数を表示する
- 1 nodeに、speakerIdまたはprocessingAgent、createdAt、Conversation status、Conversation root badge、親不明root badge、本文を表示する
- 本文がない場合は「（本文なし）」
- conversation rootと返信ツリーのrootを区別する
- 各処理記録について、処理AgentのEvent詳細とrun IDへの導線を表示する
- 親が保存前・取得範囲外・削除済みのmessageは親不明rootとする
- 長いスレッドは子nodeを折りたためるようにする
- 検索語とstatusで絞り込める。検索は参加者名と本文を対象にする

各スレッドの見出しには、status、counterpart、最後の活動、responseTurns、burstTurns、cooldownを表示する。これらはConversationの再開判断を監査するための値であり、Debug UIが再開可否を再計算しない。

#### Idle Conversation Gate

最新5件を、時刻、判断、peer、理由の表で表示する。

### 6.5 State（`/agents/:agentId/state`）

`GET /api/agents/:agentId`のoverviewを使う。

#### 現在の状態

- 状態の取得時刻と、state versionを先頭に表示する
- character、values、communicationStyle、boundaries
- 主要な値を変えたEventへのリンクを、取得できる場合は値の横に表示する
- 値がない場合と、未記録の場合を分ける

#### パネル

- **active Concern** — activeなConcernのfocus、status、そのConcernのreviewed keep件数
- **Emotion** — emotion、status、intensity、target（targetKind: targetLabel）、causeLabel、sourceKinds、origin、updatedAt
- **Relationship** — subjectId、description
- **Reflection** — 最新10件の作成時刻、status、failureReason。詳細は全Reflection
- **Reflector attempts** — 件数。詳細は全attempt
- **Memory batch** — 件数。詳細は全batch
- **Evidence resolution** — 件数。詳細は全resolution
- **PersonBasicKnowledge** — subjectごとに10 fieldを表示する。rowがないfieldはunknownとして示す
  - subjectごとに`stable`とknown件数を表示する
  - field、status、value、gap baseを表示する
  - stableはcallNameがknown、かつoccupationまたはlocationがknown
  - gap baseは表示専用の目安で、Attentionの実計算値ではない
- **PersonKnowingProfile** — subject、basic、breadth、depth、model、personCoverage、personDeficit、nameDeficit、basicDeficit、clusterCount、topicCount、displayStage
  - displayStageは`basic` / `getting-to-know` / `established`を表示する
  - basicCoverageが0.4未満ならbasic、personCoverageが0.5未満ならgetting-to-know、それ以外はestablished
  - displayStageは表示専用で、判定には使わない

PersonKnowingProfileの12列はsubjectごとのカードで表示する。最初にsubject、displayStage、basic / modelを置き、残りの指標とrawは展開できるようにする。

`basicRamp`は表示しない。bot別のAttentionWeightsをDebug UIが取得できないため、表示値がruntimeの計算とずれるのを避ける。

### 6.6 Metrics（`/agents/:agentId/metrics`）

期間は7日 / 30日 / 90日を切り替えられる。生成時刻を表示する。値は読み取り専用のSQL集計で、LLM評価はまだ行わない。

#### 読み方

- 期間、対象件数、分母を表示する
- 数値の意味を短い定義として添える
- 可能な指標は、前期間との差を表示する
- グラフを増やすより、定義とEventへの導線を優先する
- 集計の条件に一致するEventがある場合だけ、Timelineの絞り込みへリンクする
- リンク先は、期間と対応するkind / statusでFilterしたTimelineである

#### パネル

- **Concern** — active、total、切替、作成/派生、終了、寿命の中央値・平均、focus長の平均、終了理由、motiveKinds
- **Conversation** — 総数、active、inactive、user-main (active/total)、peer (active/total)、other、平均メッセージ数、平均turn数、平均時間（分）、重複active thread、no-external-action
- **Self / Reflection** — Reflection実行・completed・failed、SelfChange件数、SelfChange対象、stateChanges
- **Memory / Relationship** — Memory総数、期間内件数、Memory kind、perspective、Relationship subjects、Relationship changes
- **自律性 / Event** — idle、idle respond、idle応答率、Observation Gate engage / ignore、engage → respond、engage → no-external-action、Event kind、internal target、Observation Gate、Scheduled Task

感情Episodeの集計はMetricsに含めない。現在の感情はStateのEmotionパネルで確認する。

### 6.7 要確認（`/agents/:agentId/findings`）

「今、何を確認すべきか」を答える読み取り専用のビューである。Debug UI自身が異常を判定して保存するのではなく、既存の失敗・記録・停滞の事実を集める。

- 種別: Event失敗、Run失敗、配送失敗、Experience Integration失敗、trace gap、処理中Event、Runなし、保存断面なし
- 各項目: 種別、要約、発生時刻、対象Event / Conversation、理由、状態
- 種別で絞り込める。件数は対応するTimelineのフィルタへリンクする
- ignoreやno-external-actionは異常扱いしない。必要な場合だけTimelineのstatusフィルタから見る
- 修正・再実行・却下はできない。Event詳細へ移動して読むだけである
- 0件の場合は「要確認なし」と表示する。確認できた結果ではなく、このビューの対象項目が0件であることを明記する

### 6.8 Compare（`/agents/:agentId/compare`）

2つのEventの判断と結果を並べる。

- TimelineでEventを2件選ぶ、またはEvent詳細の「比較に追加」から開く
- URLは`left`と`right`にEvent IDを持つ
- 左と右で同じ行に、Event、Gate、Desire、DesirePolicy、expressionPolicy、Action、Tools、State changes、後処理の失敗を並べる
- 値が異なる行を強調する
- 片方だけ入力されている場合は、もう片方のEventを選ぶ
- raw JSONは各側の「詳細を表示」に置く
- 比較は表示だけであり、片方のEventをもう一方へ適用しない

## 7. 表示規則

### 7.1 Summary と詳細

- パネルの要約は日本語の項目名と表で表示する。
- raw JSONは「詳細を表示」に置く。
- statusとfailureはbadgeまたは色で示す。
- 存在しないデータを推測しない。「なし」「該当なし」「保存断面なし」と明示する。
- 結論・理由・証拠の3層を、同じ画面で往復できるようにする。

### 7.2 Eventの表示statusと話者

`statusOf`の判定順は次のとおり。

1. failureReasonがある: 失敗
2. Event statusがignored: 無視
3. finishedAtがある、またはstatusがcompleted: 完了
4. statusがprocessing: 処理中
5. それ以外: statusの値。なければRunなし

話者は、message-receivedとlegacy user-messageだけに表示する。`observation.content.peerName`を優先し、なければ`observation.actor.id`を表示する。非メッセージEventは`—`とする。

処理担当は、発話者とは別にEventの`agentId`を表示する。

### 7.3 Agent Core出力と値の由来

Agent Coreが決めた値:

- Action: type、content、recipient、reason
- Emotions: Eventで生じた、または再評価した対象付き感情
- Emotion resolutions: 今回解消した感情
- failureReason
- Tool実行

Agent Coreの判断として表示しない値:

- Desire: Desire Selectorの出力。Runtimeが`result.output.desire`へコピーしても、由来はDesire Selectorである
- DesirePolicy、expressionPolicy: Desire Selectorの出力
- 今回注目した関心: Runtimeがcommit時にactive Concernから作るConcern activity。Agent Coreが選んだのではない
- Memory / Relationshipの更新: Experience Integrationの結果

入力snapshot、Tool一覧、stateChangesを同じパネルへ混ぜない。

### 7.4 CommitとCore後処理

Commitパネルは、そのEventの同期commit結果だけを表示する。

- Event status、Run ID、Outbox作成数、今回注目した関心件数、stateChangeの要約

Memory mutationはExperience Integration、Scheduled TaskはAgent CoreのToolが作る結果である。どちらもCommitパネルへ混ぜない。

次の処理はCore後処理としてStep5の各パネルに分ける。

- Experience Integration
- ConcernLifecycleのresult（deactivated / created / derived / reviewed）
- 配送
- 派生Event
- 応答後の予測 / G3

Concern activityは「選ばれたConcernの一覧」ではない。`focused`はそのRunで中心にしたConcern、`deactivated / created / derived / reviewed`はConcernLifecycleの結果を表す。Scheduled TaskはStep4のTool結果として表示する。

### 7.5 Conversation

- ConversationはAgent所有のstatus、root、counter、cooldownを保持する。Goalやmodeは持たない。
- 返信ツリーのedgeは`message_relations`を使う。
- 同じ外部メッセージをAgentごとに複数nodeとして表示せず、Conversation statusとEvent traceをnodeへ集約する。
- 送受信方向の表示は持たず、senderを表示する。
- inactive Conversationのmessageも履歴として表示する。
- active Conversation数はbot-botだけで数える。user-botは参考に別表示する。
- Conversation Treeは最新500メッセージの背後から返信relationをたどった最大500 nodeを対象にする。取得範囲外は親不明rootになる。

## 8. 判断の境界

| 層 | 決めること | 決めないこと |
|---|---|---|
| Eventの生成元（Scheduler / Runtime） | Eventのkind、targetKind、source、occurredAt | Desire、Action、本文 |
| Gate | 通常処理へ進めるか。idleの会話経路、会話開始のpeer | Desire、Action、本文 |
| Desire Selector | Desire、DesirePolicy、expressionPolicy | Action type、本文、Tool利用 |
| Agent Core | 方針の範囲でのTool利用、Action、本文、EmotionAssessment | Desire、DesirePolicy、expressionPolicyの再評価 |
| Runtime（Commit） | 決定済み結果の記録、状態変化、Outbox | 上流の判断のやり直し |
| Core後処理 | 経験適用、Concern lifecycle、次回予測、配送、派生処理 | このEventのActionの再判定 |

- この表はDebug UIの表示順とパネルの境界に使う。層をまたぐ値を1つのパネルにまとめない。
- 「Agent Coreが決めた」と表示する値は、Agent Coreのresultに由来するものだけにする。
- 「Desire Selectorが決めた」と表示する値は、 Desire / DesirePolicy / expressionPolicyに限る。

## 9. 実装状況

この設計は、Issue 429で採用した改善案を含む。現行実装はそのすべてを実装していない。以下は、実装を修正するまで現在の画面と設計が一致しない項目である。

### 9.1 既知の不整合

- Event Timelineの表は`Conversation`列の見出しがあるが、行のセルが出力されていない。Conversation statusを表示する設計だが、現在は表示されない。
- Event詳細のパネル見出し番号がステップ番号と一致していない。Step2は`2-1`、`2-3`で`2-2`がない。Step3は`2-4`、`2-5`、`2-5`で番号が重複する。Step4は`3-1`〜`3-3`、Step5は`4-1`〜`4-6`になっている。
- 今回注目した関心（`Selected Concern`）は`eventDecisionView`で計算されるが、新しい設計で置くStep4のCommitに表示されていない。
- Event traceの`stateChanges`は取得できるが、専用パネルがない。
- `/api/agents/:agentId/trace-gaps`はAPIとしてあるが、画面から呼ばれていない。Event台帳に起点のない更新を通常traceと区別して表示するNFR-12の画面表示は未実装である。
- Tool実行の「詳細を表示」は、現在`tool_executions`の`input`と`result`も含む。これは「Toolの生入出力全文は表示しない」という §2 の原則と一致していない。
- StateのReflection / Reflector attemptsの「詳細を表示」は、Reflection runの`input`・`output`と`reflection_tool_executions`の`input`・`result`も含む。Toolの生入出力を表示しない原則と一致していない。
- Peer Initiation Gateの判断は、現在`conversationRouteDecision`へ保存されないため、専用に表示できない。

### 9.2 採用したが未実装の設計

- Event詳細の結論ヘッダー、判断サマリ、Step内の「入力 → 判断 → 出力」、Step badge
- 入力・判断・出力を分ける表示と、Desire Selectorの`expressionPolicy`表示
- Timelineのcompact表示、全列表示、検索、期間、異常のみ、異常の短い理由、URL state
- 要確認ビュー、Compareビュー、関連Eventパネル
- Metricsの前期間比較、Stateの変化元Event参照、関連Event取得、要確認集約、Peer Initiation Gate監査記録のためのread data / 保存
- Stateの値から変化元Eventへのリンク、スレッド見出しのcounter / cooldown、検索・折りたたみ
- Metricsの定義・分母・前期間差・Timelineへの絞り込みリンク
- 未実行・対象外・記録なしの区別、日本語主ラベル、用語ヘルプ

## 10. テスト方針

- `tests/unit/debug-ui.test.ts`
  - ページの現在の見出し
  - queryがSELECTのみ
  - Agent ownership filter
  - HTML escape
  - Eventのdecision / commit / post-process
  - Conversation Tree / Idle Gate / 親不明root
  - HTML shellがページ名、ナビゲーション、ルーター関数、主要ヘルパーを含むことの確認
  - summary helperの定義
  - クライアント側の全route実行とAgent選択画面の操作は未test
- `tests/unit/debug-ui-person-knowing-profile.test.ts` / `tests/integration/debug-ui-repository.test.ts`
  - PersonKnowingProfileの表示とrepositoryの読取り契約
- `tests/unit/conversation-tree.test.ts` / `tests/integration/conversation-tree.test.ts` / `tests/integration/conversation-normal-message.test.ts`
  - Conversation TreeのCT-1〜CT-11
  - message_relations / conversation_messages / message_processingのjoin
  - Conversation rootと返信ツリーrootの区別
- page scriptの構文チェック
- `tsc` / `eslint`

採用した設計を実装するときは、少なくとも次を追加する。

- 5 Stepの入力・判断・出力が同じ形式でHTMLへ出力されること
- 結論ヘッダー、失敗・例外、判断サマリの順序
- Timelineのcompact / all、検索、期間、異常のみ、URL state
- 要確認とCompareのルート、入力不足時の表示
- 未実行・対象外・記録なし・なし・失敗の区別
- StateとMetricsから対応するEvent / Timelineへのリンク

## 11. 関連

- NFR-12
- AC-27
- ADR-9
- [Issue 145](../../issues/145-debug-ui-event-decision-changes-following.md)
- [Issue 146](../../issues/146-debug-ui-event-flow-alignment.md)
- [Issue 147](../../issues/147-debug-ui-redesign.md)
- [Issue 148](../../issues/148-debug-ui-commit-vs-post-process.md)
- [Issue 149](../../issues/149-debug-ui-merge-commit-step.md)
- [Issue 150](../../issues/150-debug-ui-human-readable-summaries.md)
- [Issue 151](../../issues/151-debug-ui-summary-helpers.md)
- [Issue 152](../../issues/152-debug-ui-event-purpose-helper.md)
- [Issue 427](../../issues/427-debug-ui-page-panel-design.md)
- [Issue 428](../../issues/428-d1-conversation-goal-model-cleanup.md)
- [Issue 429](../../issues/429-debug-ui-usability-design.md)
