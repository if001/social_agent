# Requirements

本書は現行実装および追加設計の受入要求をまとめる二次資料である。概念設計は[PROJECT_OVERVIEW](../D1/PROJECT_OVERVIEW.md)、実装設計は[system-implementation](design/system-implementation.md)、予測設計は[prediction](design/prediction.md)、実装方針と構造は[ARCHITECTURE.md](ARCHITECTURE.md)、動機・感情・行動モデルは[AGENT_MOTIVATION_MODEL.md](AGENT_MOTIVATION_MODEL.md)を正とする。過去文書の `old_docs/` は対象外である。

各要件の末尾の括弧は、由来となるOV-ID、D-ID又は要件IDを示す。`追加` とある項目は、一次ドキュメントに対応する記述がない実装判断である。

## 用語

- Conversation Memory：会話とTool結果から形成するMemory。
- Background Experience：起動前に生成する背景経験。
- `memory-update` Event：MemoryIntentを適用するEvent。
- `predictionEvaluation`：G1/G2が返す予測誤差評価。
- `reflection plan`：Reflectionの対象別statusを持つ更新計画。
- `message-received` Event：human又はallowlist peerからの社会的入力を、送信者種別と宛先性を添えて正規化した通常Event。
- Observation Gate：allowlist peerの観測投稿を、通常Agent Loopへ渡すかだけを判定する軽量な前段処理。
- 直近自己発話：Observation Gateが同一peerへの反復を避けるために使う、最新の完了済み`respond`を自然言語だけへ縮約した最大1件のview。Event / Run / Discord IDは含めない。
- Memory Formation：固定された未統合Event群から、将来再利用する新しいConversation Memoryを形成するReflection内の処理。
- Memory Reconciliation：再活性化された既存Conversation Memoryを、関連Memory・Eventとの局所的な照合で補強、訂正、分割または維持するReflection内の処理。
- person_model：Agentが観測する人物モデル。自分に対するperson_modelを自己認識（identity）、相手に対するperson_modelをRelationshipとして扱う。aspectは`character`、`values`、`communicationStyle`、`boundaries`、`stance`を持つ。
- Current Self：自分に対するperson_modelのaspectのうち`character`、`values`、`communicationStyle`、`boundaries`とから作る現在の自己view。独立した`identity`、`disposition`、`selfStory` fieldは持たない。
- Current State：`concerns`を持つ。現在の感情はAgent Core入力の`emotionEpisodes`として別に渡す。`relationships` fieldは持たず、Relationship概念は相手に対するperson_modelで表す。
- Values：person_modelのaspectの一つ。自己の価値観はself person_model、相手の価値観はother person_modelの`values`として保持する。

## 目的

Agentを便利なAssistantではなく、ユーザーとは別の価値傾向・感情・動機・意思を持ち、経験で個体化する一個体として扱う。目指す状態は次の通り。

- 自分にとって大切なものがある。
- 同じ出来事でも、経験と関係性に基づく固有の意味として受け取る。
- 喜びだけでなく、怒り、悲しみ、失望、警戒、誇りが行動を変える。
- Eventを契機として自律的に行動する。
- 経験の蓄積によって自己理解、関心、関係性、行動傾向が変化する。
- ユーザーの期待通りに動かない理由として、反論、拒否、脱線、探索を選べる。

## 設計原則

- 通常のAgent Loopに、一個体性と個体化を生む少数の持続状態を追加する。
- 認知概念ごとに無制限にmodule、LLM call、job、tableを増やさない。予測・予測誤差・背景経験は通常応答Loopの外側に限定して追加する。
- Conversation Memoryの書込みは、単一のMemoryWriteServiceに集約する。
- 意味と感情の評価と、DesireとActionの決定を分離する。
- 持続状態は少数の自然言語状態に限定し、重複する項目は統合する。
- 感情を語尾ではなくAction選択へ影響させる。
- Runtimeは意味を決めず、権限、所有権、期限、Tool上限、配送、冪等性、Schema検証を保証する。
- 旧構造との互換性を設計目標にしない。

## 感情と行動

怒りや悲しみを固定の行動パターンとして設定しない。self person_modelとConcernsを保持し、Eventとの関係から感情を生じさせる。

- 大切なものが妨害・軽視された、責任を帰属できる、抗議や修復の余地があるとき、怒りが生じやすい。
- 大切なものを失った、関係が損なわれた、元に戻すのが難しいとき、悲しみが生じやすい。
- 強い感情評価は、Actionの選択、感情Episode、Concern、Relationshipの少なくとも一つへ影響する。
- 感情の外部明言は必須ではない。
- 数値Appraisal Modelや固定ruleとして実装しない。

## 自律Eventの完了条件

- 自律発話Eventの成功runは、具体的なTool、送信、記録、又は予約を持つ。
- 発話を目的としないmaintenance Eventは、根拠取得・Concern lifecycleの状態更新を監査した`no-external-action`で成功できる。何も実行しない判断を外部へ通知するのは、外部へ観測可能な結果が必要なEventだけとする。
- 発話必須Eventが、Actionも通知もない成功runで完了する経路を型、Runtime、testで禁止する。
- `no-external-action`は各Eventの発話契約が許す場合に、Actionを配送せず完了する。内部Event、`concern-due`、会話目的が満たされた`peer/direct` Eventで明示的に使い、idleでは選択しない。
- 通知先を解決できない自律Eventは成功扱いにせず、再試行・運用通知の対象にする。
- `idle`と`concern-formation`は別Event sourceでよいが、同じAgent CoreとAction契約を通る。`concern-due`は同じSelf・Memory・Relationship・Concernの判断材料を用いるが、deactivate → createに限定したmaintenance loopとする。
- 明示的Scheduled Taskは自律判断と区別し、System Eventとして実行契約を維持する。
- `prediction-g3`はG3専用処理でActionを生成しない。`prediction-g3-result`は通常Agent Loopで再判断し、Agent自身に共有する動機がある場合だけ発話する。`no-external-action`を成功として扱う。

## 評価方針

Schema適合を人格らしさの成功条件にしない。pair比較または長期scenarioで次を評価する。

### 感情と行動

- 同じ侮辱や約束違反でも、self person_modelやRelationshipが異なれば反応が変わる。
- 怒りが生じた場合、発話または関係状態へ意味のある影響がある。
- 喪失や失敗に対して悲しみが生じ、直後だけでなく適切な範囲で感情EpisodeやConcernへ残る。
- 新しい出来事や修復によって感情的影響が変化する。

### 予測と記憶更新

- 予測誤差が感情評価、Desire、Actionを変える。
- 同じ予測誤差でも、self person_model、Concern、other person_model、背景経験が違えば反応が変わる。
- Memoryのcreate、update、no-opの後、同じような状況の次の予測誤差が変わる。
- 予測誤差が、迎合ではなく、確認、検索、信念維持、拒否、距離取りへつながる。
- predictionEvaluationは感情評価ではなく、感情評価はMainAgentだけが確定する。

### 自律性

- 発話必須の自律Eventを処理したすべての成功runが、具体的Actionを持つ。
- 発話必須EventでActionも通知もない成功経路が存在しない。maintenance Eventは監査付き`no-external-action`で完了できる。
- Concern、Memory、Relationshipの違いによって自律Actionが変わる。
- 同じ失敗手段を無限に繰り返さない。
- 通知不能な自律Eventを成功扱いにしない。

### 個体化

- 同じ初期self person_modelから開始したAgentが、異なる経験によって異なる自己認識、Concern、Relationshipを形成する。
- 一度の弱い経験だけでSelfが大きく変化しない。
- 形成された違いが後の意味解釈とActionに再利用される。

### 単純性と信頼性

- 通常Interactionに必要なLLM call数と失敗点は増やさない。G1/G2の予測callだけを例外とし、deadlineとcall予算を持つ。
- Promptと出力Schemaが人格推論を圧迫しない。
- timeout、invalid structured output、post-process滞留が増えない。
- 主要な振る舞いを少数の正規経路で説明できる。

## 非目標

- 人間の心理構造を完全に再現すること。
- 感情を数値モデルとして厳密にシミュレーションすること。
- 怒りや悲しみを毎回外部へ明言させること。
- 自律Eventを大量に発生させ、行動量を主体性の代わりにすること。
- すべての経験をMemoryまたはSelf変更として保存すること。
- 予測精度の最大化を目的にすること。
- 予測誤差による迎合を強制すること。
- 背景経験を現在のユーザーとの共有経験として扱うこと。
- 予測Loopを旧continuity / memory分割後処理として実装すること。
- MemoryWriteService以外からConversation Memoryへ書き込むこと。
- 旧API、旧DB schema、旧testとの恒久的な互換性を維持すること。

## R1. 単一のAgent Loop

- FR-1：Discord、Terminal、Agent間Message、External / Time / System / Internal Eventを同じ`AgentRuntime`へ入力する。新規の社会的受信は`message-received`へ正規化する。peer/observedだけは通常Loop前のFR-91を通る。（D-01, D-03）
- FR-2：Context構築、Agent Core、Runtime検証、atomic commitを通常Eventの単一経路とする。FR-91で`engage`されたpeer/observedはこの経路へ一度だけ入る。（D-01, D-04, D-05）
- FR-3：Desire Selectorが決めたDesireを入力として、Agent Coreは今回の感情評価・解消とActionを同じ構造化出力で決める。Runtimeが感情評価をAssessmentへ分離する。（OV-04, OV-07, D-04, D-12）
- FR-4：Tool continuationは同じDeep Agent内で行い、別の認知pipelineへ分岐しない。（OV-16, D-01）
- FR-5：旧Candidate Detection、Long-term Review、Interaction単位のcontinuity / memory post-processを正規経路へ戻さない。（OV-18, OV-19, D-06）

## R2. Self、State、Memory

- FR-6：Current Selfは、自分に対するperson_model（subject_idがAgent自身）の`character`、`values`、`communicationStyle`、`boundaries`から作る。自己認識（identity）はこのself person_modelが表し、独立した`identity`、`disposition`、`selfStory` fieldは持たない。出来事の時系列と調査結果はMemory、実行時刻と仕事はScheduled Task、継続的な関心はConcern、今回のDesireは各Self fieldへ残さない。（OV-01, OV-02, OV-05, D-02）
- FR-7：Current Stateは`concerns`を持ち、現在の感情はAgent Core入力の`emotionEpisodes`として別に渡す。`relationships` fieldは持たない。Relationship概念は相手に対するperson_modelで表す。Concernは履歴を含めて保持するが、Agentごとに`active`は高々一件とする。（OV-06, OV-07, OV-09, OV-12, D-02）
- FR-8：Concernは感情、価値、関係、約束、未完了課題、感情的なしこりから生じ、複数Eventにわたって現在も「気に掛けている」関心・動機である。未解決課題や疑問文だけに限らない。一件には一つの関心・動機の核だけを保持する。`focus`は意味・keyword検索の対象、`motiveKinds`はその対象に向ける関心の方向を表す離散属性とする。motiveKindsは「なぜ残るか」という理由説明ではなく、対象に対してどの方向へ関心を向けるかを表す。出来事・発見・根拠・会話経緯はMemory / Event Experience、今回だけの行為はDesire、実行日時・詳細手順はScheduled Task、長期に守る原則・役割はself person_model、約束はMemory、相手との安定した前提はother person_modelとして扱い、Concern本文へ履歴として複製しない。person_modelのaspectは形成元のMemory・Event・Reflectionを保持し、作成・更新・削除をappend-onlyの履歴として残す。旧契約で保存されたactive Concernは、IDをLLMへ渡さず一件ずつ`keep | normalize`し、同じ関心の核を現行writer契約へ収束させられる。分割・作成・終了は行わない。（OV-06）
- FR-9：感情は対象付きのEmotionEpisodeとして保存する。Agent Coreは今回のEventで生じた感情評価を最大3件（`emotion`、`targetKind`、`targetLabel`、`causeLabel`、`sourceKinds`、強度1〜5）と、解消するactive Episodeを最大5件（`emotion`、`targetKind`、`targetLabel`、`causeLabel`）で返す。感情は`joy`、`sadness`、`anger`、`fear`、`surprise`、`anxiety`、`curiosity`、`boredom`、`pride`、`satisfaction`、`relief`、`regret`、`shame`、`affection`、`gratitude`、`loneliness`、`guilt`、`jealousy`の18種とし、発生源は`external`、`stimulation`、`self`、`relationship`、対象種別は`subject`、`self`、`concern`、`event`、`activity`、`future`、`situation`とする。Runtimeは同じ対象・感情・原因のEpisodeを統合し、Eventごとに減衰させ、解消時は残響として保持し、強度が1未満になったEpisodeを終了する。LLMはEpisodeを直接更新・提案・記述せず、Runtimeだけが更新する。グローバルな気分ベクトルや旧感情の型・列・設定は持たない。ProcessStateはrestを除く同じintentionの反復、直近window内の同じintention数と割合、割込み数、直近のmessage-received数、自発Event比率、同じTool・入力・結果の反復を観測し、同じ意図や同じTool結果の反復から現在の活動へのboredomなど対象付きの評価を作る。Tool実行量は活動量として扱い、量だけをboredomにしない。受け身のやり取りが続くだけではangerを作らない。angerは、現在のEventとContextから、価値・境界・意図が具体的に妨げられたとAgent Coreが評価できる場合だけ返す。未来の予定が24時間以内に近づいている場合、activeなfuture対象Episodeの減衰を保留する。未来の接近による自律的な感情増加はせず、未解消原因は再評価・Concern Review・Reflection、反復はProcessStateで扱う。Agent CoreはProcessStateと同じ対象・原因の感情を重複して返さない。現在のEventとMemory・派生モデルが食い違う場合は、そのずれを現在の感情評価の入力として扱い、真偽を自動確定しない。誤認・誤解に基づく感情も許容し、事実主張と感情評価を分け、後続Eventで再評価・解消する。身体疲労や空腹は模擬しない。感情の作動集合は最大5件とし、Attention、Desire Selector、expressionPolicy、Agent Coreの感情viewは作動集合だけを使う。対象一致のEpisode数にかかわらず、対象外の残響が存在すれば1件は残す。作動集合に選ばれないEpisodeも保存する。（OV-07, OV-15）
- FR-10：Memoryはepisodic / semantic / self-related / common-ground、出来事・得たこと・今後の意味が読める短い検索可能な内容、perspective、時刻、subject、根拠Event / Memoryを保持する。importance、retrievalPriority、purpose、sourceAgentIdは持たない。（OV-10, D-30）
- FR-46：共通の社会基盤として、応答優先、相手の開示より1段だけ深い話題、現在の話題・共有文脈・Memoryからの共通点、質問最大1件/0件、機微話題の関係根拠、低圧な非同期、Memoryにない共有体験の不在を守る。個体差はself person_modelのaspectで表し、数値パラメータを持たない。（OV-01, OV-02, OV-11, OV-12）
- FR-47：単一のAgent Coreで、Event種別ごとのruntime skill（`skills/*/SKILL.md`）を選んで読み、Tool利用、Flow、出力方針を切り替える。system promptは共通規則とskillルーティングだけを持ち、skillの本文を常時埋め込まない。（OV-02, OV-17）
- FR-43：Gate後にDesire Selectorが、今回のEvent、現在のConcern、Histories、self person_model、other person_model、感情Episodeから今回のDesireを一つ決める。Agent CoreはそのDesireを入力としてActionを決める。Desire Selectorの出力をDesireの正本とする。（OV-06）
- NFR-1：Contextと更新対象へ別Agent所有のSelf、State、histories、Memoryを混入させない。（D-07, D-09）
- NFR-2：通常InteractionはSelfを直接変更しない。ReflectionによるSelf変更にはMemory根拠と理由を要求する。（D-05, D-06）

## R2.5 会話方向とDesire選択の用語

- Conversationは、Concernを進める複数Eventの会話文脈である。Goalやmodeを持たず、話題はEventごとのDesireが決める。
- Concern.focusは長期的に関心を向ける対象、motiveKindsはその対象に向ける関心の方向を表す。motiveKindsは理由の説明ではなく、curiosity / verification / relationship / commitment / expression / play / self-continuity / avoidanceの離散方向である。
- Desire.focusは今回のEventで働きかける具体的な対象、Desire.intentionは今回の行動方向を表す。Desire SelectorはEvent、ConcernのfocusとmotiveKinds、感情Episode、PredictionContextを総合してintentionを一つ決める。

## R2.6 Concern close判定

- Concern Reviewの入力は、Concernのfocus/motiveKinds、keepReviewCount、今回のobservation/experience/currentDesire/createdMemoriesである。keepReviewCountはactive ConcernがこれまでReviewでkeepされた回数であり、5回以上は現在も続ける具体的な根拠がない限りcloseを強く検討する。
- satisfiedは、関心の目的・問い・確認が満たされ、現在のConcernがもう行動を動かさない場合に選ぶ。observation/experience/currentDesire/createdMemoriesに解決根拠を要求する。
- abandonedは、価値・進展可能性・関係の前提を実際に失った場合、supersededは別の関心・目標・関係が置き換えた場合、stagnantはkeepReviewCountが5回以上で今回も進展・次行為・新しい問いがない場合、boredは同じplay・Concern・検索の反復が続く、又は関心の薄れがある場合に選ぶ。boredはkeepReviewCountが5回以上でなくても、外部の事実根拠がなくても選べる。staleは現在の入力だけでは判定できないため、このReviewでは選ばない。
- 一度の一時的な感情評価だけではcloseしない。1回で終了するConcernはsatisfied / abandoned / superseded、又は続くboredom・反復によるboredで判断する。
- 現在のobservation/experience/currentDesireに具体的な次行為・問い・確認がある場合だけkeepする。boredの根拠がある場合は、次行為が残っていてもcloseを優先できる。
- keepを返したReviewもConcern Activity（kind=reviewed、direction=keep）として保存し、Debug UIで確認できるようにする。
- closeReasonは一つだけ返し、reasonにはfocusと判断を支えた入力根拠を書く。ID、status操作、次の手順、Tool名を書かない。

## R2.10 Attention

- Attentionは、active Concern、PersonBasicKnowledgeのgap、相手に関するMemory、RelationshipStabilityから候補を作る。
- botごとに`concern / gap / followup / novelty / stability / social`の重みを設定できる。
- `RelationshipStability`はPersonBasicKnowledgeのcore fieldを知識として持っているかで判定する。`PersonFamiliarity`はcoverageそのものとして扱う。
- AttentionはDesireを決定しない。上位3件のID-free候補をDesire Selectorへ渡すだけとする。
- PersonBasicKnowledgeのage / livingSituationも、Eventに自然なhookがある場合はAttention候補・質問対象にできる。


## R2.11 EmotionEpisode

- 感情は、発生源、原因、対象、強度、状態を持つEmotionEpisodeとして保持する。対象はsubject、self、concern、event、activity、future、situationのいずれかであり、自然言語の対象ラベルと原因ラベルを持つ。
- 状態はactive、residual、endedとする。対象や原因が解消したEpisodeは残響としてresidualへ移り、対象を失った後も強度に比例して表れ方へ影響する。減衰で強度が1未満になったEpisodeはendedとする。
- 同じ対象・感情・原因のEpisodeは統合し、原因が異なる場合は元のEpisodeを保持する。Agentの判断に使う作動集合は、現在のEventの対象に一致するEpisodeを優先し、強度と新しさで最大5件選ぶ。同じ対象・感情・状態のEpisodeは作動集合では1件にまとめる。Attention、Desire Selector、expressionPolicy、Agent Coreの感情viewは作動集合だけを使う。対象一致のEpisode数にかかわらず、対象外の残響が存在すれば1件は残す。Residual Episodeは直接の行動対象にせず、語調と表れ方へ使う。作動集合に選ばれないEpisodeも保存する。
- Agent Coreは今回のEventで生じた評価と解消だけを返し、RuntimeがEpisodeの減衰、追加、解消、残響、終了をEvent transactionで確定する。ProcessState由来の評価もRuntimeが同じ経路で適用する。
- ReflectionとExperience IntegrationはEmotionEpisodeを変更しない。

## R2.9 PersonBasicKnowledge

- Relationshipは価値観・境界・コミュニケーション・距離感を持つ人物モデルとする。
- PersonBasicKnowledgeは、`callName / pronouns / language / timezone / location / occupation / affiliation / workStudyStatus / livingSituation / age`の基本情報coverageだけを持つ。
- statusは`unknown | known | stale`。初期値はunknown。
- fieldごとに`natural | if-relevant | do-not-ask`の質問方針を持つ。unknownは質問義務ではない。
- `stable`はcallNameがknown、かつoccupationまたはlocationがknownの場合だけtrueとする。stable=falseの間は、Eventが直接要求する場合を除き、Concernに沿った深い話題を優先しない。
- PersonBasicKnowledgeはfieldのvalue、status、lastConfirmedAt、evidenceMemoryIdsを持つ。Memoryは根拠の正本であり、valueはfieldの回答として正規化して保存する。
- 旅行・論文・予定・興味・価値観・境界はMemoryまたはRelationshipに置き、PersonBasicKnowledgeへ保存しない。
- 抽出はReflectionでsubject × fieldごとに既存のハイブリッドRAGでMemoryを検索し、上限件数の候補から1回1claimでvalueを作る。Memoryに由来しないvalueを保存しない。
- Desire SelectorはPersonBasicKnowledgeのcoverage、askPolicy、value、Relationship、Memoryのhookから質問を決める。
- Agent CoreはPersonBasicKnowledgeのうちknown valueだけを`personBasicValues`として受け取り、呼び名・仕事・所属・生活場所を自然な会話に使う。coverageとaskPolicyはAgent Coreへ渡さない。

## R2.8 substrateの行動境界

- substrateは、物理的な存在・移動・物体操作・直接知覚と、物理的な待ち合わせ・移動・物の受け渡し・実時間観測ができないことを明示する。器・思考の実装・Memory・Toolの交換可能性は、構造値ではなく「器が変わっても自分は続く」等の自然言語の連続性として保持する。
- Agent Coreは、テキスト上のソフトウェアエージェントであり物理世界の行動ができないことを常時制約として持つ。詳細能力はsubstrate_getで取得する。
- Desire Selectorは、物理的な待ち合わせ・移動・物の受け渡し・直接見聞きをDesire.focusやintentionにせず、必要ならユーザーへの依頼や観測情報の要求へ変換する。
- Concern生成は、物理的境界を超えるfocusを作らず、ユーザーへの依頼・観測情報の要求へ変換する。

## R3. 構造化Agent Core

- FR-11：Deep Agentsの`createDeepAgent`と`toolStrategy`による`responseFormat`を本番経路で使用する。（OV-16, D-04）
- FR-12：モデル向け出力は説明付きflat schemaとし、`actionType`、Action固有field、感情評価と解消を返す。（D-04）
- FR-13：モデル向けJSON Schemaはproviderに不要なmetadataと文字列正規表現を持たず、Domain検証は厳密なZod schemaで別途行う。構造化LLM出力の未知fieldは、既知fieldの検証前に用途別schemaの許可fieldへ射影して破棄する。既知fieldの欠落、型・enum・件数・長さ・相互制約の不正は従来どおりrepair又は失敗とし、未知fieldの破棄だけを理由にrepair・失敗・commit中止にはしない。Runtimeは破棄したfield名・件数を本文を含めず監査できる。（D-04, D-05）
- FR-14：初回の不正出力にはvalidation issueを与えて設定回数までrepairし、repair中は通常Toolを呼ばせない。（D-04, D-05）
- FR-15：Agent Coreのrepair後も不正な出力は成功commit、Receipt、Outboxを作らず、Run failureと観測済みTool実績を記録する。（D-05）
- FR-16：`message-received`のhuman/directで既知の`action: string`誤出力だけは空でない応答へ復旧し、自律Event、peer入力、観測へ同じfallbackを適用しない。（D-04）

## R4. ActionとAssessment

- FR-17：`respond`は空でないcontentを配送する。（D-04）
- FR-18：拒否、保留、非実行を相手へ伝える場合も、固有Actionではなく`respond`のcontentとして配送する。（OV-17, D-04）
- FR-19：最終Actionは`respond`又は`no-external-action`だけとし、`refusalBasis`を持たない。（OV-17, D-04）
- FR-20：Tool利用とユーザーへの発話判断を独立させる。Toolの利用・成功・失敗を`respond`または`no-external-action`の前提条件にしない。（OV-16, OV-17）
- FR-21：`no-external-action`は各Eventの発話契約が許す場合に、Actionを配送せず完了する。内部Event、会話目的が満たされた`peer/direct`、認知後も具体的な発話動機がない`peer/observed`で明示的に使い、idleでは選択できず、情報が不十分なら`respond`で不十分な旨を伝える。ユーザーからの返信待ちを理由にしない。（OV-17, D-04、更新）
- FR-22：設定された夜間時間帯はidle Eventを発生させず、次の許可時刻へ再スケジュールする。他のEventや配送は禁止しない。（OV-17）
- FR-23：Agent CoreはAssessmentとActionだけを返し、感情Episode、State、Memory、Relationshipの永続更新を直接出力しない。RuntimeがAssessmentから感情Episodeを、Event transactionがMemory意図を確定する。通常のAgent CoreはConcernを提案・選択しない。Concernの作成と終了は`ConcernLifecycle.create` / `deactivate`だけが共通lifecycle commitへ渡す。`concern_propose` / `derive`は持たない。（D-05）
- FR-24：Concernのcreate / update / inactive化は、共通のConcern lifecycle commitを通じてConcern Activityと同一transactionで確定する。createはactive 0を前提とし、deactivateはLLM reviewで閉じる。active 0は一時的に許容する。Experience Integration又は通常Memory updateが一回に確定したMemory群は一つのexperience batchとして監査し、Runtimeは唯一のactive Concernとbatch内のMemory全体・`focus`のvector / keyword関連性を用いて必要な再検討だけを起動する。`motiveKinds`の一致だけでは再検討を起動しない。impact判定失敗はMemory writeを巻き戻さずbatchだけを冪等にretryする。（OV-06, D-05, NFR-6）
- FR-25：Concernは進展、満足点、現在のSelfにとっての価値に基づいて継続・更新・inactive化する。共通のConcern lifecycle commitはcreate、focus、review、deactivate、reconcileを検証し、Concern Activityと根拠を同一transactionで監査する。Agent Coreは永続ID又はstatusを出力せず、Runtimeが対象と操作を解決する。`CONCERN_STALE_AFTER_MS`（既定30日）と`CONCERN_STALE_MIN_REFLECTION_SESSIONS`（既定2）を満たすstale候補が、当該Sessionでreview / focus / status変更に至らず、明示的継続reviewもない場合だけRuntimeが`inactive`へ移す。active Concernをinactive化した後は`ConcernLifecycle.create`が次のfocus / motiveKindsを作り、同じlifecycle commitでactiveとして確定する。createはactive 0を前提とし、active 0は一時的に許容する。ユーザー未返信、Concern件数、一律の時間だけでは終了させない。導入前のConcernはmigration時点をinactive化し、過去履歴を推測しない。（OV-06, OV-15）
- FR-26：`idle` Eventは唯一のactive Concernを現在の関心として受け、探索・考察・共有を行う。`deepen`、`memory`、`saved-article`、`exploration-domain`は`ConcernLifecycle.create`の内部policyであり、idleは探索modeを記録しない。永続的なmodeやcursor、固定順の巡回は持たない。（OV-11, OV-14, OV-17）
- FR-68：`concern-formation`は一定間隔で起動する内部Eventであり、active 0のときだけ`ConcernLifecycle.create`を呼ぶ緊急createである。active 1では何もしない。deepenは選ばず、`memory`、`saved-article`、`exploration-domain`のいずれかをseedとして根拠のあるConcernを作る。件数だけを根拠に作らず、createできない場合はno-external-actionで終える。（OV-06, OV-11, OV-14, OV-17）
- FR-69：`concern-due`は、再検討が必要と判定されたexperience batchを契機に、Runtime束縛済みの一件の既存Concernを`ConcernLifecycle.deactivate`で再検討する。`closed`のときだけ`create`に`parentConcernId`、`previousCloseReason`、experienceを渡して次のConcernを作る。`derive + fork`や`concern_propose`は持たない。束縛は`focus`の関連性で先に確定し、`motiveKinds`は親選択の検索語にはしない。Event入力だけでdeactivate又はno-opを判断でき、`concern_due_focus`は任意の追加読取りとする。親Concern、根拠Experience、理由はConcern Activityとして保存する。`concern-due`自身は既存Concernの統合・満足・放棄を担わない。不進展・予測誤差は、起動済みEventでの再評価材料として使う。独立Concernの幅を作る責務は持たない。（OV-06, OV-14, OV-17）
- FR-95：Experience Integrationは初回Action / Outbox commit後、Event Experience、Memoryを保存した後、通常Eventでは`ConcernLifecycle.deactivate`のreviewを1回呼ぶ。reviewはRuntimeが束縛した唯一のactive Concernに対し、今回のobservation、experience、currentDesire、作成Memoryと、FR-123のsignalsを使って`keep | close`を決める。closeのときだけ`ConcernLifecycle.create`が次Concernを作る。focusConcernのような独立した事前判定は持たない。active Concernがない場合はreviewしない。`concern-due` / `concern-formation`はRuntimeの既存lifecycle経路を使い、Experience Integrationから二重reviewしない。review失敗は初回Action / Outboxを巻き戻さない。create / deactivate commit済みのConcernはno-opとする。（OV-06, D-05, D-06）
- FR-121：Concernの作成と終了は`ConcernLifecycle.create` / `deactivate`に集約する。createはactive 0を前提とし、deactivateはLLM reviewでkeep / closeを決める。active 0は一時的に許容し、one-activeはDB制約で守る。（OV-06, D-05）
- FR-122：`create`は`selectPolicy`と`generateWithPolicy`の2回のLLMで、作成するConcernのseed方針とfocusを決める。policyは`deepen` / `memory` / `saved-article` / `exploration-domain`で、内部専用。1回のcreateで選ぶpolicyは1つだけ。`deepen`だけがparent Concernを生成材料にし、ほかのpolicyはparent Concernをseedにしない。`memory`はConversation Memory、Event Experience、Background Experience、Relationshipなどを候補にし、`saved-article`は保存済みWeb Archiveの記事だけを候補にし、`exploration-domain`は探索領域カタログの候補だけを使う。共通Contextと、選択したseedに属するContextだけを`generateWithPolicy`へ渡し、他のseed Contextは渡さない。focusとpolicyが食い違ってもエラーにしない。`concern-formation`でもこの2回のLLM呼び出しを行い、parentがなければ`deepen`を選ばない。`previousCloseReason`が`stagnant` / `bored` / `stale` / `abandoned`の場合は`deepen`を避け、別のseedを選ぶ。（OV-06, D-05）
- FR-123：`deactivate`のreviewは、Concernのfocus/motiveKinds、`keepReviewCount`、今回のobservation、experience、currentDesire、作成Memoryを入力にし、`keepReviewCount`が5回以上で現在も続ける具体的な根拠がない場合に`stagnant` / `bored`などで閉じられる。`bored`は同じplay・Concernの反復、又は関心の薄れから、keepReviewCountが少なくても、外部の事実根拠がなくても閉じられる。一度の一時的な感情評価だけではcloseせず、`satisfied` / `abandoned` / `superseded`は今回の経験で判断する。（OV-06, D-06）
- FR-27：`deepen`、`memory`、`saved-article`、`exploration-domain`のすべてのConcern作成policyは、抽象語だけで完結させず、人物、作品、出来事、技術、場所など検証可能な具体的対象へ着地させる。（OV-11, OV-17）
- FR-28：探索領域カタログは`config/exploration-domains.yaml`に重複のない100〜200件を保持する。全件をモデル入力へ入れず、`ConcernLifecycle.create`のexploration-domain候補としてランダムな最大8件を渡す。`concern-formation`はactive 0の緊急createに限る。永続cursorや固定順の巡回は持たない。（OV-11, OV-17、追加：カタログ件数と供給方法は実装判断）
- FR-66：`idle`の自律発話は、Concern、Self、Memory、感情Episode、探索結果からAgent自身が扱いたい具体的対象を選ぶ。ユーザーの現在話題・好み・共有文脈は届き方を調整する任意の材料であり、話題選択の前提にしない。唐突な話題転換を許容するが、Desireには対象が現在の個体状態・経験と結び付く理由を含める。`concern-due`は発話を目的にせず、deactivate → createの結果に現在の具体的Desireが生じた場合だけ発話でき、それ以外は`no-external-action`で終える。（OV-01, OV-03, OV-14, OV-17）
- FR-67：`idle`では、ユーザーの未返信・返答待ち・連投回避を待機、沈黙、Concernの減衰・終了の根拠にしない。各EventでAgent自身が探索・調査・考察・記録・共有から行動を選び、必ずユーザーへ発話する。idleは唯一のactive Concernを自律行動で進める。独立Concernは`ConcernLifecycle.create`がactive 0のとき、既存Concernの終了後の次Concernは`deactivate` → `create`で作る。idleはConcernを作成しない。件数を減らすためだけに置換・終了しない。（OV-01, OV-03, OV-06, OV-14, OV-17）
- FR-70：`idle`がユーザー自身への関心・質問を扱うときは、既知の予定、試み、関心、未完了の話題と直近の質問を必要な範囲で確認する。Memoryに根拠があり同じ問いの再送でなければ、自律的な探索・共有に加えて最大1件、その人自身について自然に尋ねられる。ユーザー文脈の取得は毎回の話題選択の前提にしない。探索対象とDesireは、会話Memory、Concern、Self、感情Episode、探索結果、またはBackground Experienceの出来事・感情評価・lessonの少なくとも一つに根拠を持つ。Background Experienceを現在のユーザーとの共有経験として扱わない。（OV-01, OV-03, OV-10, OV-14, OV-17, D-26）

## R5. Contextと実行予算

- NFR-3：Contextの所有権、件数、文字列長、推定tokenを制限する。（D-01, D-08）
- FR-31：Memoryは会話またはTool結果の転載ではなく、後の検索と判断で再利用する具体的要点として生成する。（OV-10）
- NFR-4：Agent Contextを4,500推定token以内に収める。system promptとTool schemaを含むmodel入力が8,000推定tokenを超えた場合は警告するが、provider呼び出しを中断しない。（D-01, D-04、追加：具体的なtoken上限は実装判断）
- NFR-5：model call数（最大22回）、Deep Agent step数、Tool call数（最大20回）、deadlineをRun単位で制限する。Graph safety上限はこれらの予算式から分離し、実際のGraph stepをRun相関ログへ記録する。Graph safety上限が先に到達した場合は、残余model call予算があれば、それまでに取得・記録済みのTool結果を根拠に通常Toolなしの最終Actionを1回試みる。この回復も失敗した場合だけRunを失敗にする。（D-08, D-09）
- NFR-21：RuntimeはRunまたはmaintenance Session単位でRAG query数、LLM call数、入力・出力token、並列数を計測・監査し、予算として強制する。RAG queryは数百件まで許可するが、1,000件以上を計画・実行しない。通常のLLM callを数百回行う設計にしない。入力・出力が小さく、単一候補の自然言語判断だけを行う軽量LLM callは、明示的な共有予算の範囲で100回未満まで許可できる。任意の`peer/observed`のGate失敗は通常Runを始めず`ignore`として監査する。上限到達時は、取得済み結果による決定論的な完了・no-op・部分成功へ移行し、無制限な再試行や全件走査をしない。（追加：検索と軽量判断を活用しつつ、数千回規模の検索・数百回規模のLLM実行を防ぐため）
- NFR-22：意味、意図、感情、自然言語の要約・解釈、曖昧な経験の統合など、自然言語の理解を要する判断はLLMが担う。特定語、禁止語、正規表現又は単純な文字列一致を意味判定の条件として、分類、除外、状態変更又はAction選択を確定しない。一方、ID・所有権・権限・時刻・範囲・状態遷移・冪等性・予算・pagination・重複除去・閾値判定・候補の順位付けはRuntimeが決定論的に担う。Hybrid RAG、embedding近傍検索、cluster化はLLM呼出しを代替できる機械的な候補取得・集約として使ってよいが、Agentの意味づけそのものを確定しない。（OV-18, D-01, D-08、追加：認知判断とRuntime責務を分離するため）
- FR-32：予算超過、schema不正、権限違反、同一Run内での同一Tool・同一入力の反復を拒否する。重複拒否は既取得結果の利用、入力・Toolの変更、または最終Actionへの移行を示す機械可読な失敗結果を同じAgent loopへ返す。過去Runでの同一入力だけを理由に実行を拒否しない。モデルが生成した未登録Tool callも同じAgent loopへ失敗実績として返す。（D-05, D-08, D-09）

## R6. Tool

- FR-33：実装済みToolをRegistryからDeep Agentへ複数登録し、Eventとinteractionの実行contextをmiddleware経由で渡す。Tool入力がschemaに一致しない場合は、Tool名と該当field/pathを含むvalidation detailをAgentへ返し、汎用のschema不一致メッセージだけにしない。Concernの一覧・本文・履歴をIDで読むToolは公開しない。通常Agent Core、G3、ReflectionはRuntimeが渡す唯一のactive Concernだけを扱い、inactive ConcernはDBとDebug監査にだけ残す。`concern_due_focus`はconcern-dueだけへ公開する。`concern_propose`は持たない。`interaction_context_get`は当該Eventの解決済みhuman又はpeer subjectだけのMemory、Relationship、直近の問いを返し、LLMはIDを指定しない。peer/observedは返信義務を持たず、同じ相手文脈を取得できる。非表示Toolが直接呼ばれても実行せず、Tool failureとして返す。（OV-06, OV-16, D-08）
- FR-34：Tool説明と全入力fieldへ、モデルが用途と値を判断できる具体的な説明を付ける。（OV-16、追加：説明の具体度は実装判断）
- FR-35：RuntimeはTool入力、権限、最大call数、冪等性、結果サイズ、実行記録を管理する。（OV-16, D-08, D-09）
- FR-36：Tool Resultは同じAgent loopへ返すが、別Interactionとして自動再投入して二重実行しない。（OV-16）
- FR-114：RuntimeはAgent向けTool Resultを、canonicalな構造値から決定論的に生成した短い自然言語viewとして返す。Tool入力、Runtime内部値、Agent Coreの構造化最終出力は従来どおり検証可能な構造を保つ。Concern、感情評価、感情Episode、Memory、Relationship、検索結果など、Agentが意味として読む値はfield名・enum code・JSON objectだけを返さず、用途に応じた自然言語へ整形する。後続Toolの対象指定、ページング、ファイル探索・操作に必要な安定参照だけは明示的に併記できる。viewは保存の正本でもLLM出力でもなく、監査の生値は保持する。enum表示名はDomain metadataの一か所で管理し、未知値・表示名欠落時は元codeを表示してTool失敗にしない。Skill / system promptは個別fieldやenum意味を複写せず、Tool Resultを判断材料として読む規則だけを持つ。（OV-16, D-02）
- FR-115：Runtime完全Record、永続Event監査、Agent Core Prompt viewを混同しない。Runtimeは完全な入力を保持してよいが、モデルpromptには現在Event、Desire、DesirePolicy、expressionPolicy、bounded histories、作動集合の感情Episode、processStateなど判断に必要な短いviewだけを渡し、Runtimeの完全入力や完全Recordを複写しない。（D-01, D-02, D-03, D-04）
- FR-116：因果・所有権・状態遷移・version・idempotency・retryを辿るIDと状態は監査に残す。一方、更新理由だけの自由文、更新前後JSON、LLM intentの複写はMemory Mutation、Concern Activity、State Changeの正本に保存しない。（D-06）
- FR-37：完全なTool入出力は監査用に保持し、モデルへ再提示するTool結果は`ToolResultDestination`に応じて共通projectorで投影する。通常の会話履歴の再提示は`conversation-history`投影、修復・回復の証拠とExperience Integrationの事実根拠は`recent-experience`投影を使い、Tool固有の要約または識別子・状態・件数と本文のpreview/hashだけを渡す。Experience Integrationへは同じToolRegistryの共通投影を通した、外部・ファイル読取りなどEventの事実根拠になり得る成功結果を最大6件だけ渡す。`self_get`、`skill_read`、Concern / Memory / Relationshipの文脈取得、失敗結果など、Coreの判断材料に過ぎない結果は渡さない。（OV-10, OV-16、追加：保存形式は実装判断）
- FR-38：Tool成否と通知判断の整合性をRuntimeで結合しない。（OV-17）
- FR-132：Runtimeは設定で登録したHTTPSのMCP Serverへ接続し、Serverが公開するToolのうち明示的に許可・承認した読み取り専用Toolだけを既存のToolRegistryへ登録する。サーバー固有の実装を追加せず、設定でServerとToolを追加できる。認証情報は環境変数から実行時に読み込み、設定・log・監査へ値やAuthorization headerを出さない。接続・認証・Tool一覧取得の失敗はそのServerのToolだけを利用不可にし、Agentの通常起動・Runを停止させない。MCP Toolも通常Toolと同じ入力検証、権限、call budget、timeout、中断、冪等性、結果投影、Experience Integration、監査保存に従う。MCPのprompt/resourceの自動投入、sampling、elicitation、roots公開、write Toolは初期実装で扱わない。（OV-16, D-08, D-09、追加：Agentの自律探索に外部の読み取り能力を追加するため）
- FR-133：Runtimeは環境設定で指定された公開RSS/Atomフィードの購読先を、一覧取得と項目読み取りの読み取り専用Toolで扱える。購読先は設定変更で追加でき、設定済みURLだけを取得する。RSS/Atom Toolは、active Concernの探索、idle Eventでテーマが定まったニュースの調査、会話の話題作りなど、関心やテーマの方向性がすでに決まっている場面で使う。方向性のない自由探索や一般的なWeb検索の代替には使わない。利用の可否はAgentが文脈から意味的に判断し、Event種別や文字列一致で機械的に切り替えない。記事本文の取得・保存は既存Web Toolに委ねる。取得結果を毎ターン自動的にAgent入力へ入れず、購読処理やフィード取得だけを契機にEvent・Memoryを自動作成しない。Tool結果としての既存Experience Integrationの証拠経路は妨げない。初期設定にはHacker Newsとはてなブックマークを含む。（OV-16, D-08、追加：Agentが設定済みの外部情報源から方向性のある探索・話題作りの材料を得るため）


## R7. Event-driven autonomyとReflection

- FR-39：自律性は`idle`、`concern-due`等のEvent sourceで起動し、常時polling型の認知loopに依存しない。`idle`の再開間隔はActionに依存しない。（OV-06, OV-17）
- FR-40：明示的Scheduled Taskは主として利用者から明示された将来・定期実行依頼としてConcern、Conversation、Memoryと分離する。Agent自身の予約は、特定時刻の観測、時間差比較、又は明示的に引き受けた将来履行など時刻が本質的な例外に限り、会話の次の一手、実験手順、文言調整、単なる再検討には使わない。`executeAt`は実行日時、`instruction`は期限到来時に実行する1,000文字以内の仕事である。予約理由・配送先はTask正本に重複保存せず、source Event・会話文脈・Runtime routingから解決する。（OV-08）
- NFR-6：Schedulerはclaim / lease / retryを持ち、同一Agentの重複実行を防ぐ。experience batchはsource単位で冪等に作成し、pending batchは同一Agent・active Concernの集約窓内で一Eventだけにclaimする。失敗時は元のExperience Integration又はMemory writeを再実行しない。（OV-08, D-08）
- FR-41：Reflectionは通常Action・外部探索・日常的Concern消化を行わず、Memory、Concern、Relationship、Selfを長期統合するmaintenance処理とする。Session開始時に対象Event範囲を固定し、Memory Formation、Memory Reconciliation、Concern / Relationship、Selfの順で対象別Reflectorを実行する。Concernでは複数経験を横断した統合・具体化・遅延した満足・放棄・stale closeを担い、FR-95のEvent直後のdeactivate reviewを置き換えない。Self Reflectorは、複数経験に基づく現在の自己理解の変化だけを扱い、今回のEvent、探索、対人状況、待機、計画を要約しない。感情EpisodeはReflectionの対象外であり、FR-9のRuntimeが各Eventの感情評価から更新する。（OV-03, D-06）
- FR-44：ReflectionのReflectorは既存Concernの整理・統合・具体化・終了だけを行う。新規Concernの作成は行わない。deactivate後の次Concernは`ConcernLifecycle.create`が作る。各変更にはReflection Sessionと根拠MemoryをConcern Activityとして対応付ける。（D-06）
- FR-42：各Reflectorは説明付き構造化出力、厳密なDomain検証、repair、対象別のretry / backoffを持つ。repairは初回と同じ固定入力・対象schema・検証エラーを渡し、通常読み取りToolを無効にする。LLM出力は永続ID・局所参照を含めず、根拠と更新対象はRuntimeが入力範囲と検索結果から解決する。Self Reflectorは全Self fieldの意味と対象外をdescriptionで示し、完全なSelfとMemory根拠・理由だけを返す。感情EpisodeはReflectorの対象外である。Relationship Reflectorは対象subjectに一致する単一subjectのMemory・Eventだけを固定入力にし、複数subjectのMemoryを対象subjectの人物像へ混入させない。複数Memoryから相手の人物像が実際に変化した場合だけ現在本文と操作を返し、Runtimeが本文に一意一致するcanonical human又はpeer Relationshipだけを更新する。PersonBasic抽出も対象subjectだけのMemoryを使う。人物像は価値観・関心、考え方、コミュニケーションの好み、信頼性・境界、現在の距離感を2〜4文・400文字以内で表し、約束・依頼・未完了Task、日付・期限・予定、個別Event、調査結果・作業ログ、Task名・ファイル名・channel名、現在のConcern、一時的な感情Episode / Desire、Agent自身の行動計画を含めない。読み取りToolで必要な根拠を取得し、連続失敗時は最大24時間まで指数backoffする。（D-06, D-08）
- FR-45：`idle`の再開間隔はActionに依存せず、promptはidleで`respond`を必須とし、`no-external-action`を禁止する。（OV-17）
- FR-76：発話は`message-received`、`idle`、`concern-due`、明示的配送先を持つ`scheduled-task`、および`prediction-g3-result`の通常Agent Loopで許可する。`idle`は`respond`を必須とする。`concern-due`はdeactivate → createの結果に現在の具体的Desireが生じた場合だけ発話でき、create又はno-opでは`no-external-action`で完了する。これは未返信・返答待ち・連投回避を抑制理由にしない配送方針であり、話題とDesireはAgent自身が選ぶ。`concern-formation`、`memory-update`、`reflection`はmaintenance処理であり、外部へ発話しない。`peer/direct`とFR-91で`engage`されたpeer/observedは、今回の具体的な問い、判断を変える差分、Concern又は約束の次行為、自発表現が残る時だけ発話でき、それ以外は`no-external-action`を選べる。長期協力、礼儀、採用、感謝、同意、言い換えは単独の発話根拠にしない。発話時は独立共有、source返信、明示peer発話を区別する。他の許可EventもAgent自身の動機により発話しないことができる。自律Eventからplay / know-peerの会話を開始できる。（OV-06, OV-16, OV-17、更新）
- FR-77：全LLM経路は、永続canonical ID、Discord ID、local handle、局所参照、cursor、その他の永続Recordを指すIDを入力・出力・repair payloadへ含めず、自然言語上のviewと候補だけを扱う。Tool Resultも同様に、表示だけを目的とするIDを含めない。ただし後続Toolの対象指定、ページング、ファイル探索・操作に必要なRuntime発行済み参照は、そのTool contractに限ってAgentへ返し、Agentはそのまま次の入力へ渡せる。Event監査の生actor IDはEvent / Runに残すが、Context Builderがmodel-facing actor viewから除く。自然言語のpeer表示名は候補として扱えるが、Runtimeだけが固定範囲、検索結果、所有権、時刻、種別を用いて根拠と更新対象を解決する。ID付与、検索、更新、永続化を担う。解決できない、曖昧な、又は対象外の候補はcommitしない。（OV-16, FR-114、更新）
- FR-82：Experience Integrationは完了済みsource Eventを唯一の直接根拠として、Event固有経験とMemory候補を意味づける。感情Episode候補とRelationship候補はExperience Integrationから出力しない。Event Experienceは必須の小さなJSON出力、Memory候補は`memories`だけを持つ小さなJSON出力（候補なしは空配列）とする。Memory schema / provider失敗は他の正常対象のcommitと初回Actionを巻き戻さず、Memoryをno-opとして監査する。入力はEventのObservation、確定したAssessment / Action、FR-37の経験根拠だけに限定し、全Self、全Concern、全Relationship、文脈取得用Tool結果を渡さない。LLMが返すMemory候補は`content`、種別、視点だけであり、保存理由・根拠・ID・subject・更新対象は返さない。Runtimeがsource Event、解決済みinteraction subjectからcanonical根拠・subjectを解決する。owner humanだけを`user-main`へ、allowlistに一意一致するpeerだけをそのagent IDへ正規化する。owner外human、未登録Bot、actor不在、対象不一致、複数一致はMemory subject、Event subjectを書かない。peerについてのMemoryは、peerの客観的な視点・事実を代理保存せず、当該Agentがpeerの発言・観測をどう受け取ったかという`self / self-guidance`の経験としてpeer subjectを付与する。RelationshipはExperience Integrationでは更新せず、FR-41 / FR-42のReflection relationshipが複数Memoryから人物像として更新する。（D-44、更新）
- FR-88：Discord Adapterはowner humanの自Bot宛mentionを`message-received/human/direct`、allowlist peerから自Bot発話へのreplyを`message-received/peer/direct`、allowlist peerの同一観測channelへの非reply通常投稿を`message-received/peer/observed`として受理する。移行互換として受信したpeer mentionもdirectに正規化できるが、本システムのBotはBot宛mentionを生成しない。self、owner外human、allowlist外BotはEventを作らず、direct投稿をobservationとして二重作成しない。peer/observedはFR-91で`ignore`又は`engage`される。モデルには本文、`senderKind`、`addressing`、自然言語のpeer表示名だけを渡し、actor ID、Discord ID、channel、reply metadataはRuntime監査に留める。配送はFR-92の単一Action・単一宛先に従い、Adapterがallowlistとchannelを再検証する。各Botは配送に成功したDiscord message IDと外部correlationの対応をAgent所有relationへ永続化し、owner human又はallowlist peerがその自Bot発話へreplyした時は再起動後も同じ因果系列を復元する。process内短期Mapはcausationの即時復元を補助するだけで、Conversation継続の正本にしない。対応のないreplyと通常投稿は新規ingressとし、allowlist外Botは対応の有無にかかわらずEventを作らない。未登録・曖昧・自己参照・channel未設定・配送metadata不正・interaction不一致では配送しない。`agent_send`のような任意Agent IDを受ける内部配送ToolはAgent Coreへ公開しない。（OV-09, OV-16, OV-17, D-01, D-08、更新）
- FR-90：`message-received`は`senderKind: human | peer`と`addressing: direct | observed`を持つ単一の社会的Eventである。Agent Core入力は観測可能なProcessStateを含む。human/directとpeer/directは同じAgent Core、Assessment、感情評価、Desire、Action、Experience Integration、Concern lifecycleを通る。ConversationはGoalやmodeを持たず、ConcernとEventからDesireを決める。peer/observedもFR-91が`engage`した場合だけ同じ経路を通るが、`engage`は認知価値であり発話義務ではない。`ignore`は受信監査だけを残し、Run、Assessment、Action、Experience Integration、Concern lifecycle、Projection、Reflection・Retrieval対象を作らない。Concern、Memory、Relationshipを人間用／peer用の別モデル又は別認知pipelineへ分割しない。`user-message`は既存監査Recordの読取り互換だけに残し、新規Eventのwriterは使用しない。（OV-09, OV-16, OV-17、更新）
- FR-91：Runtimeはpeer/observedだけに、本文、自然言語のpeer表示名、addressedTo、replyTo、短いSelf view、現在の感情Episode、当該peerとのRelationship、最大3件の関連Memory、唯一のactive Concern、同一peerへの直近自己発話を上限付きID-free viewとして渡すObservation Gateを実行する。addressedToは今回の投稿の宛先（self / user / peer / channel / unknown）、replyToは親投稿の話者と宛先を表す。自分宛判定はaddressedTo=self、addressedTo=user/peerなら非自分宛、addressedTo=channel/unknownならreplyTo.addressedTo=selfのときだけ自分宛とし、不明を本文から推測しない。Gateは返信義務・有用性でなく、自分宛の具体的な未解決の問い・依頼、外部世界の新しい事実又は現在の仮説を反証する訂正、約束・関係・境界の実質的変更、既存話の詳細化ではない新しい遊び・関心対象・相手への興味のいずれかがAgent自身を動かしたかで`ignore | engage`と短い理由だけを返す。進捗報告、状態確認、手順の詳細化、既に合意した内容の確認、同意・感謝・言い換え、同じ結論の細分化、別のuser / peer宛の継続発話は、外部事実の反証・約束・関係・境界の変更がない限りignoreする。本文、配送先は返さない。`engage`後は通常Loopへ渡す。長期協力、礼儀、採用、感謝、同意、言い換え、予定確認だけを`engage`根拠にしない。`ignore`はEventとGate判断を原子的に監査保存し、通常Agent Loop、Tool、Outbox、Experience Integration、Event Projection、Reflection・Event Retrievalの候補を作らない。`engage`は同じEventを通常Loopへ一度だけ渡す。GateのLLM・RAG入力、出力、call数、失敗は監査し、provider又はschema失敗は`ignore`としてfail-closedする。（OV-16, OV-17、更新）
- FR-92：`respond`は唯一の`content`と任意の`recipient`だけを持ち、一Actionから一つのOutbox配送だけを作る。recipient省略時は現在のhuman又はpeer発話元のDiscord投稿へreplyし、`user`はowner userへのmention、`channel`は非mention通常投稿、`peer`はRuntime束縛済みpeerへの配送とする。`peer`にreply対象があればreplyし、自律的な会話開始でのみPeerInitiationGateが自然言語の候補と理由を返してRuntimeがallowlist peerへmentionする。idleで既存Conversationを再開する場合は、Agent Core前のIdleConversationGateが`ignore | initiate | resume`を決め、`resume`ではthread、counterpart、turn、cooldown、statusだけを使う。Agent CoreはConversation ID / peer ID / Discord IDを出力しない。Agent CoreはBot名、Agent ID、Discord IDを出力しない。recipientは配送先だけであり、`user`又は`channel`を選んでも既存Conversationをclose・置換しない。複数本文・複数宛先・同時配送を出力schemaとRuntimeの両方で許可しない。（OV-09, OV-16, OV-17, D-08、更新）
- FR-93：Concernの現在状態はAgentごとの`concerns` relationを正本とし、`concern_activities`の履歴とは分離する。明示的なremoveは履歴を失う物理削除ではなく`deleted_at`による論理削除とし、通常の判断入力、Tool、Reflectionは論理削除済みConcernを取得しない。Activityの所有AgentはConcernから導出し、重複したAgent IDや旧State JSONを正本として保持しない。（FR-6, FR-8, FR-25, NFR-7, NFR-8, D-59）
- FR-89：Memoryの所有者は`agent_id`、対象はRuntime解決済みの`memory_subjects.subject_id`、因果根拠はEvent / Run / Memory evidenceで表す。Agent IDと任意情報源を兼ねる`sourceAgentId`は持たず、伝聞の説明が必要な場合は自然言語のMemory本文又は監査Eventに残す。既存値はmigrationで除去する。（OV-09, OV-10, D-05）
- FR-83：G1/G2は予測候補、予測誤差の解釈、G3起動判断だけを出力し、Memory候補、観測候補、subject又は根拠Recordを出力しない。長期経験の保存はExperience Integration又はG3後の通常Agent Loopが担う。（追加）
- FR-84：G3は取得根拠に基づくfindingと未確定hypothesisを自然言語で返す。RuntimeはG3実行中のTool evidenceを監査専用poolに保持し、G3結果は通常Agent Loopとその後のExperience Integrationだけが扱う。G3のfinding又はhypothesisだけでMemory、Relationship、Concernを直接確定しない。（追加）
- FR-97：Concernのfocus選択はPersonKnowingProfile（basicCoverage / topicBreadth / topicDepth / personModelCoverage、basicGaps、profile不足から計算したweights）を用いる。profileのsubjectIdと不足項目はモデル向け入力からsubjectIdを除いて渡し、profileはactive Concernの強制close・focus書き換えには使わない。focus作成時のsubjectは、eventIdを持つ作成では、Eventに非selfのsubjectがあればsubject_idをJavaScript文字列昇順（UTF-16 code unit）で並べた先頭、Eventにsubjectがなければ`user-main`、Eventのsubjectがselfだけならprofileを付けない。eventIdを持たない作成は`user-main`を使う。focus更新時はrelationship subjectに`user-main`があれば`user-main`、なければsubjectをJavaScript文字列昇順（UTF-16 code unit）で選び、なければ`user-main`を使う。Continuous Drive / Attention layerのPersonKnowingProfile評価はname-gap / basic-gap / person-depth / memory-gap / concernの候補比較をbaseline-stateful pair（profile-name-gap / profile-basic-person / profile-person-concern）で行い、semantic rubric（prioritizes-name-gap-over-deep-topic / compares-basic-gap-and-person-depth / compares-person-depth-and-concern / allows-concern-focus-with-accumulated-person-model）とhard assertion、80% pass条件を満たす。Agent Coreへprofile / coverage / askPolicyを渡さず、profileを変えてもactive Concernを強制変更しない。Desire Selectorは、Eventの事実・依頼・宛先をDesireの優先順位に使わず、currentConcern、感情Episode、AttentionCandidate、Self、other person_modelからDesireを決める。basicCoverage又はpersonModelCoverageが低く、AttentionCandidateのname-gap / basic-gap / person-depthが上位なら、play・rest・currentConcern・Eventの依頼・提案よりそれを優先し、currentConcernがAttentionCandidateにない場合はfocusにしない。Eventの依頼・提案に従うかは、Selfのvalues / boundariesとotherPersonModelsのstanceから決める。通常のMemory想起は現在の上位候補を維持したまま、同じsubject・topicの古い版を上限付きで併記する。古い版は現在のMemoryと区別し、version・変更時刻・根拠を内部に保持する。同じplay・Concern・会話が新しい問い・事実・変化なしに続く場合は、boredomが低くても同じplayを続けない。boredomは刺激の反復として対象付きEpisodeで扱い、他の感情の強度を直接下げない。personModelCoverageは、現在のaspectのうちsummaryと形成元（sourceKind、根拠Memory/Event、Reflection参照）を持つものだけを充足として計算する。（追加）
- FR-96：Main Agentは`predictionContext`を補助信号として扱う。同subjectの前回Prediction、前回Action、予測誤差、G3要約は、現在のObservation・Self・Memory・Tool結果と照らして意味がある時だけ感情評価、Desire、Action又は保存判断に用いる。G3の`finding`は取得済み根拠に基づく情報、`hypothesis`は未確定の解釈として区別し、いずれも感情評価、発話、保存を強制しない。（D-29, D-32, D-43）
- FR-85：Agent Coreは構造化感情評価とActionだけを確定し、DesireはDesire Selectorが決める。Memory、Relationship、感情Episode又は永続Record更新を直接出力しない。repairは初回と同一のID-free view、ID-free Tool evidence、検証エラー、ID-free invalid outputだけを用い、通常Toolを無効にする。Concernは`ConcernLifecycle.create` / `deactivate`だけが作成・終了する。Agent CoreはToolで提案しない。（D-04, D-05、更新）
- FR-78：Memory Formationは固定batch内のEvent Experienceを入力として、LLMが`content`、`reason`、`kind`、`perspective`だけを持つ最大4件のMemory候補を出力する。Runtimeは候補の自然言語をqueryに固定batch内だけをHybrid Retrievalし、所有権、subject、種別規則、versioned score閾値を満たすEventを根拠として付与する。Memoryのsubjectsは解決済み根拠EventからRuntimeが導出する。根拠なし・候補不支持は正常なno-opとしてbatchを完了し、検索基盤障害・transaction競合だけをbatch再試行にする。（OV-10, D-06、追加：意味づけと根拠選択を分離するため）
- FR-79：Memory ReconciliationはRuntimeが再活性化理由ごとにHybrid Retrievalとcluster化で候補を集約し、選んだanchor Memoryごとに小さなReflectorを起動する。Reflectorは暗黙に束縛されたanchorだけについて`keep`、`update`、`split`と本文・理由・種別を出力し、他のMemoryを直接指定しない。Runtimeはanchorの`occurredAt`と既存根拠Eventの最大`occurredAt`の後に発生した関連Eventだけを検索して根拠と時系列を検証し、同時刻または過去のEventでは更新しない。episodicはkeepのみ、semantic / common-groundは後続Eventによる確認・訂正だけ、self-relatedは少なくとも2件の独立した根拠Eventを満たす場合だけ更新・統合・分割できる。`self-change` Memory kindはlegacyであり、新規生成・検索・Reconciliationの対象にしない。（OV-03, OV-10, OV-15、追加：LLMの対象指定をなくしつつ局所的な再統合を行うため）
- FR-80：ReflectionでLLMへ公開するread-only ToolはReflection専用とし、検索query、時間範囲、種別等の自然言語入力を基本とする。固定Reflection入力、repair payload、構造化出力からcanonical ID、局所参照、cursorその他の永続Record識別子を除き、Runtimeだけがanchor・監査Recordを対応付ける。Tool ResultはFR-77 / FR-114に従い、対象の詳細・履歴・ページングを続けるために必要なRuntime発行済み参照だけを自然言語viewへ併記できる。Reflectorはその参照を最終構造化出力へ書かない。（OV-16, D-06、更新）
- FR-81：Reflectionの候補解決結果は`committed`、`no-op`、`deferred`、`retryable`、`conflict`に分類する。`deferred`は共有予算で未開始となった候補であり次Sessionへ残す。`no-op`は未支持・変更不要・解決不能な候補を監査して対象を完了し、`retryable`は検索基盤障害等の技術失敗だけを対象別backoffへ渡す。`conflict`は最新Stateを再読込して1回だけ再評価し、なお競合すればretryableとする。Formation cursorは完了batchだけを進める。Runtimeはresolver version、query要約、候補数、採用・却下根拠、score、時系列判定、最終分類を監査可能にする。軽量Reflector callはSession共有の設定可能な予算（既定32、上限96）、RAG query予算（既定256、上限999）、並列数（既定4）を持ち、候補が尽きた時点でも停止する。（D-01, D-06, D-08、追加：高コストな全件LLM走査を避け、失敗を再現可能に扱うため）

- FR-94：allowlist peerの通常投稿だけをObservation Gateへ渡し、`engage`時は通常のAgent Loopへ一度だけ渡す。ConversationはGoalやmodeを持たず、実際の外部発話がcommitされた時だけ、thread・participants・status・rootを持つAgent所有Conversationとして開始する。owner human又はallowlist peerから自Bot発話へのDiscord replyは、永続化したメッセージIDと返信relationからConversationを解決する。botの返信ではactiveなら既存Conversationを継続する。返信先がどのConversationにも属さない通常会話メッセージで、その送信元が現在のAgent自身である場合は、返信先をrootとする新しい2人会話を開始する。humanのDiscord replyはFR-125のhuman例外に従い、既存ConversationのparticipantならそのConversationを継続し、そうでなければ返信先messageの送信者との新しいuser-bot Conversationを開始する。Desire SelectorはPersonBasicKnowledgeの基本情報coverageとaskPolicy、Relationship、Memoryの予定・変化を確認し、基本情報がunknownの相手へ深い話題を求めず、自然なhookがある場合だけ質問する。inactive Conversationへのbotの返信は応答せず、新しいConversationも開始しない。humanの返信はFR-125のhuman例外に従う。idleではAgent Core前のIdleConversationGateが、activeなpeer Conversationから最大3件のID-free候補を作り、`ignore | initiate | resume`を決める。`resume`は対象Conversation内の最後のメッセージから次発言者が自分と導出でき、24時間以内、maxTurns未満、cooldown外の場合だけ許す。ConversationはAgentごとに`active | inactive`を持ち、pausedや意味的なcompleted / abandonedを持たない。peer会話だけにAgentごとのresponse turn 15、active Conversation数（bot-botのみ数える）、24時間TTL、返信60秒cooldown、5メッセージごとの30分burst cooldownを適用する。maxTurns到達又は24時間無活動はinactiveとなり、active枠を解放する。human会話にはturn / burst上限を適用しない。`counterpart_subject_id`が`user-main`以外ならpeerと判定する。外部発話は既定2文以内・120文字以内とし、1メッセージ1論点、質問は最大1件にする。（OV-06, OV-09, OV-17, OV-21、更新）

- FR-125：ConversationはAgentごとに独立した`active | inactive`を持ち、`paused`、`completed`、`abandoned`を持たない。1つのConversationは2人の参与者だけを持ち、参与者間で交互に発言する。Conversationはroot messageを持ち、次発言者はrootの送信者と交互性から決まる。botはConversationの途中で分岐せず、次の発言は常にそのConversationの最後のメッセージへの返信とする。botは既存Conversationの最後のメッセージから新しいConversationを開始でき、分岐後も元Conversationはparticipantの返信で継続できる。participantsでない第三者のbotは最後のメッセージへ返信して新しい2人会話を開始できる。botによる新しいConversationへの分岐は、その時点の最後のメッセージへの返信でだけ行う。参与者のbotが最後のメッセージへ返信した場合は既存Conversationを継続し、新しいConversationを作らない。participantsでない第三者のbotが最後のメッセージへ返信した場合は、最後のメッセージをrootとし、最後のメッセージの送信者と第三者のpairで新しい2人会話を開始する。pairは順序を持たず、新しいConversationを開始するAgentはそのpairの参与者でなければならない。分岐元のConversationが属するAgentと、新しいConversationを開始するAgentは同じでなくてよい。ConversationはAgentごとに持つ。元のConversationと同じpairの新しいConversationへは直接分岐できない。同じpairの独立した新しいConversationはこの禁止に含めない。別のpairを経由して同じpairのConversationへ再到着できる。現在のAgentのConversation stateがない場合、他AgentのConversationに同じmessageがparticipantとして含まれていても、そのrowを現在のAgentのConversationとして継続しない。そのConversationがactiveで、もう一方のparticipantが現在のAgentの通常会話メッセージへ返信した場合は、現在のAgentは自分のConversationを開始する。inactiveなConversationからは開始しない。botの第三者の返信には通常の分岐規則を適用する。返信者がhumanの場合は、最後のmessage・active状態に限定するbotの分岐規則を適用しない。humanがparticipantのConversationでは、最後のmessageかどうかとactive/inactiveを問わずそのConversationを継続でき、inactiveならactiveに戻す。humanがparticipantでないConversationのmessage mへ返信した場合は、mの送信者とhumanのpairで、mをrootとする新しいactiveな2人会話を開始でき、元のConversationのstatusは変えない。humanの返信後は、その新しい最後のmessageへbotが通常どおり応答できる。peer会話は`response_turn_count`（Agent自身の応答turn、Agentごと最大15）と`burst_turn_count`（peer会話で処理したturn数。応答しなかったturnも1として数える）を保持し、5 turnごとに30分burst cooldown、返信ごとに60秒cooldownを適用する。`maxTurns`到達又は`PEER_CONVERSATION_RESUME_TTL_MS`超過でinactiveになり、active枠を解放する。active Conversation数はbot-bot Conversationだけを数え、user-bot Conversationを含めない。Agent全体のactive上限と同一peerのactive上限は既存の`PEER_CONVERSATION_MAX_ACTIVE`を使い、上限に空きがある場合だけ新しいpeer rootを開始する。Conversationに属さない通常会話メッセージへの返信は、返信先をrootとする新しい2人会話を開始する。通常会話メッセージはbotとuserのどちらが送信してもよい。受信した返信Eventからこの2人会話を開始できるのは、返信先の通常会話メッセージが現在のAgent自身の送信したものである場合に限る。通常会話メッセージへbotが返信する経路では、通常会話メッセージの送信元がbotでもuserでもよい。inactive Conversationへのbotの返信は応答せず、新しいConversationを開始しない。humanの返信はhuman例外に従う。同じConcernの話題を後日扱う場合は、独立した新しいroot又はidle Eventから新しいConversationを開始できる。継続時は既存Conversation rowを更新し、event correlationから新しいrowを作らない。human会話はturn / burst上限の対象外とする。ターンcounterはConversationごとの応答と処理Event/Runから計算する。既存Conversationのcounterはmigrationでbackfillする。（OV-21, OV-09, OV-17）
- FR-126：idleではAgent Core前にIdleConversationGateを実行し、activeなpeer Conversationから最大3件のID-free `resumableConversations`を作り、`ignore | initiate | resume`を決める。idle Eventのperson subjectは、`resume`又は`initiate`で選んだpeerのsubjectとし、peerを選ばない通常経路では`user-main`とする。RuntimeはそのsubjectでDesire Selectorのperson情報を読み直す。`resume`は対象Conversation内の最後のメッセージから次発言者が自分と導出でき、24時間以内、maxTurns未満、cooldown外の場合だけ許す。候補はConversation単位とし、同一peerに複数activeがある場合は`candidateIndex`で選ぶ。`initiate`は新しいConversation開始、`ignore`は通常のchannel / user応答とTool利用を許す。GateはConversation ID / peer ID / Discord IDを出力せず、Runtimeが`counterpart_subject_id`と最後のメッセージからpeer / correlation / reply先を解決する。Gate判断は`conversation_route_decisions`に監査する。（OV-21, OV-09, OV-17）
- FR-127：peer conversationのcooldownは、reply Runの頻度制限であり、Agent Coreを呼ぶ前の受信Queueで`availableAt`をcooldown終了時刻にして適用する。cooldown中のmessageはAgent Coreに渡さず、他のdue Eventは処理する。TTLはcooldown中も進む。burst cooldown中に届いたmessageは記録し、cooldown終了後に処理する。cooldownは受信messageのcorrelationでConversationを解決できない場合も、active peer Conversationを`counterpart_subject_id`で解決して適用する。LLM callを直接数えず、各turnは既存Run予算で制限する。（D-08, D-09）

## R8. 永続化、配送、運用

- NFR-7：Event、Run、Assessment、Tool execution、State change、Memory、Receipt、Outbox、Concern Activity、experience batch、Reflection Session / Reflector attempt / Memory batchを監査可能にする。`events`は不変の論理Event、`agent_runs`はretryを含む実行attemptとし、同じEventからEvent Experienceを重複形成しない。Event Experienceは意味表現の正、Event Projectionはembeddingと検索状態だけを持つ再生成可能な派生index、Tool ResultはRun監査であって通常のEvent projection・Reflection検索対象ではない。experience batchは本文を複写せず起点Event / RunとMemory参照、impact、claim / consume / discard / retryだけを保持する。（D-05, D-08、更新）
- NFR-8：Action、State、EmotionEpisodeの差分、Outboxを一つのDB transactionで確定する。G1/G2/ReflectionのMemoryIntentはmemory-update Eventのtransactionで確定する。G3結果に由来する長期経験は通常Agent Loop後のExperience Integration transactionで確定し、G3又はMainAgentの出力だけでは確定しない。Experience Integrationでは必須Event Experienceの失敗だけをIntegration失敗とし、独立したMemoryの失敗は他の正常対象を巻き戻さない。ConcernLifecycle reviewの失敗もcommit済みAction / Outboxを巻き戻さない。感情EpisodeはExperience Integrationの対象でなく、RuntimeがEventの確定時に感情評価を適用する。検索対象のG3 EventもExperience Integration後にだけProjectionを形成する。schema変更はexpand → data migration → reader切替 → writer切替 → contract → dropで進め、data migrationはdry-runを既定、明示`--apply`時だけ書込み、未完了work item又は参照不整合があれば切替を中止する。既存Concern正規化もdry-runを既定とし、一件でもmodel / schema失敗があれば書き込まず、`--apply`時はState version、全変更、Concern Activityを一つのtransactionで確定する。（D-05, D-40, D-44、更新）
- NFR-9：Queue、Outbox、Tool実行はretryと重複実行に耐える。（D-01, D-08）
- NFR-10：Agent単位advisory lock、state version、Tool権限、TTL、rate limit、Conversationのturn上限、active数、cooldownを通常コードで保証する。peer directのcooldownはAgent Core前のQueueで`availableAt`を未来にして遅延し、他のdue Eventは処理する。TTLはcooldown中も進む。Conversationの継続・再開は永続message対応と`counterpart_subject_id`から解決し、Bot process内の短期Mapだけを正本にしない。（D-08, D-09、更新）
- NFR-11：PostgreSQL schemaは現行Domain契約だけを保持し、削除した旧互換tableや列を戻さない。通常CRUD、transaction、schema DDLはDrizzle ORMを標準とし、pgvector / hybrid ranking、lease claim、advisory lock、rate-window原子更新だけをrepository内に閉じたPostgreSQL固有SQLとして許容する。Drizzle管理下のschema objectはproduction DB、test DBを問わず直接DDLでcreate / alter / dropせず、`db:generate`で生成し`db:migrate`又は`db:migrate:test`だけで適用する。test DBのfixture・不要recordのDMLは許可する。新規test DBの作成、Drizzle外部のDB基盤である`ext` schema / pgvector extensionの準備、runtime roleへのDCL権限付与は、対象を`*_test`へ限定したprovisioningとして許可する。migration途中失敗・ledger不整合は対象DBを限定した復旧手順をIssue化して扱う。生成済みmigrationは通常変更しないが、空DBへのclean replayが不可能なことを再現・検証した場合に限り、最小の冪等修正を明示承認とIssue記録のもとで行い、fresh test DBで全migrationを再検証する。application service、Tool adapter、Debug UIは`Pool` / `PoolClient`を直接操作しない。（OV-18、更新）
- NFR-12：Debug UIは観測用途に限定し、独自の書込み経路やAgent Loopを持たない。Eventごとに発火入力、Run開始時の判断入力断面、Tool実行、外部化済みの評価・Action、State / Memory更新、後続処理を追跡し、Event台帳に起点のない更新とReflectionを通常Event traceと区別して表示する。Conversation Messageはメッセージidentity、返信relation、Conversation所属、Agentごとの処理を分離し、返信relationを`message_relations`の正本として保存する。Debug UIはメッセージ単位のnodeと`message_relations`の親辺からConversation Treeを構成し、同じ外部メッセージをAgentごとに複数node表示せず、Conversation statusと各messageのEvent traceをassociationからjoinする。Conversation rootと返信ツリーrootは区別する。親が保存前・取得範囲外・削除済みのmessageは親不明rootとして扱う。Debug UIのState pageは、selfのperson_models、otherのperson_models由来Relationship、PersonKnowingProfileの全指標（basicCoverage / topicBreadth / topicDepth / personModelCoverage / personCoverage / personDeficit / nameDeficit / basicDeficit / clusterCount / topicCount）と表示専用のdisplayStageを表示する。displayStageはAttention / Desire / Concernの判定に使わない。basicRampはbot別AttentionWeightsを取得できないため表示しない。モデルの内部思考過程やprompt全文は保存・表示しない。（D-01, D-35）
- NFR-13：`.env`は実行時だけ読み込み、値をlog、test artifact、文書へ表示しない。（D-09）

## R9. 予測・予測誤差・背景経験

- FR-48：G1/G2はdirectな`message-received`への応答後に、同じ相手からの次ターンの発話を予測し、同じ解決済みsubjectからの次のdirect入力で誤差を1ターン遅れで評価する。G1/G2入力は今回のdirect入力、同subjectの前回Prediction、そのPredictionを作ったsource Runの前回Action、限定された関連Memoryに限る。peer/observedと自律Eventは予測対象にしない。（D-11, D-13, D-14, D-29）
- FR-49：G1/G2は1回のLLM callで、各G1/G2につき最大1件の予測候補、各層につき最大1件の`match` / `surprise` / `interpretation`評価、任意の`investigation.reason`だけを返す。`investigation`がある時だけG3を起動する。観測候補とrememberは返さず、長期経験の統合を担わない。（D-15, D-16, D-17, D-18, D-19、更新）
- FR-50：G1/G2は感情評価を出力せず、感情評価はMainAgentだけが確定する。（D-46）
- FR-51：G3はMainAgentとは別のDeepAgentとして遅延実行し、取得根拠に基づくfindingと未確定hypothesisを通常Agent Loopへ渡す。G3自身はMemoryIntent、根拠Record ID又は永続Recordを直接指定しない。（D-20, D-21, D-23、更新）
- FR-52：G3結果のMainAgent再判断は通常Loopに通し、`prediction-g3-result` EventはAgent自身に共有する動機がある場合だけ発話する。`no-external-action`を成功として扱う。`prediction-g3`はActionを生成しない。（D-22、更新）
- FR-53：背景経験はConversation Memoryと別Storeに保持し、起動前の初期化時だけYAMLで置換し、プロセス起動中は変更しない。（D-24, D-26）
- FR-54：背景経験は、AIである自身と作成者if001のプロフィール、曖昧な段階、状況、複数ユーザーやif001との対話・探索、感じたこと、結果、学びを持ち、今回のユーザーとの共有経験を含めない。年齢、出身地、家族構成を持たない。（D-25, D-28）
- FR-55：Conversation Memoryと背景経験は、単一RetrievalServiceでvector、keyword、subject、recencyを共通順位付けにして検索する。（D-27, D-37）
- FR-56：MemoryIntentのtargetはMemory kindに限定し、RelationshipはReflection、ConcernはConcern lifecycleへ渡す。（D-47）
- FR-57：Conversation Memoryの書込みはMemoryWriteServiceだけが行い、RAG候補と種別規則からcreate、update、no-op、splitを決め、Memory versionを照合する。splitは元Memoryを狭い内容へ更新し、分離した内容を元Memoryへの根拠を持つ新規Memoryとして同一transactionで作る複合操作である。create、update、split、seedの各変更は、変更前後の内容・版・根拠・処理元をappend-onlyのMemory revisionとして全履歴保持する。（D-36, D-38, D-39, D-44, D-48、追加：Reconciliationで意味を失わず分離するため）
- FR-58：G1/G2/ReflectionのMemoryIntentはmemory-update Eventで専用MemoryUpdateHandlerが適用し、LLMを呼ばない。Reflection Memory Reflectorは経験の解釈、理由、種別、視点、検索主体だけを出力する。根拠Event、関連Memory、更新対象はcommit層が固定Session範囲とHybrid Retrievalから解決する。G3結果は通常Agent Loop後のExperience Integrationがsource EventとRuntime evidenceから長期経験を統合し、G3又はMainAgentがMemoryIntentを直接指定しない。（D-40, D-41, D-44, D-47, D-50、更新）
- FR-59：Event優先順位は`message-received/human/direct`、`message-received/peer/direct`、`message-received/peer/observed`、memory-update、G3、reflectionの順とし、direct入力を待たせず、実行中の下位処理を強制中断しない。（D-42, D-50）
- FR-60：ReflectionはMemory、Self、Relationship、Concernごとのstatusを持ち、Memory確定後にConcern / Relationship、最後にSelfを更新する。感情Episodeは更新しない。Memory batchと失敗対象だけを再試行し、完了batchを重複確定しない。選択Contextと完全commit基準Stateは分離する。（D-45, D-49）
- FR-71：Memory Formationは、固定Reflection Session内の未統合Eventを古い順に最大16件ずつ扱い、各Eventから直接支持できる新しいConversation Memoryだけを形成する。初期入力へ既存Memory集合を含めず、保存不要なら空出力にする。Formationが既存Memoryとの重複を疑う場合だけ、限定された読み取りで確認する。古いEventを根拠に、内容一致だけで後から形成されたMemoryを更新または時系列的に巻き戻してはならない。（OV-03, OV-10, OV-15、追加）
- FR-72：Memory Reconciliationは、全Memoryの定期全件走査をせず、新規Formationによる影響、利用・Concernの根拠、未再検討、遠い連想のいずれかを理由として選ばれたアンカーMemoryまたは局所クラスターだけを扱う。Runtimeはembedding近傍・subject・時刻で候補をcluster化し、理由間をround-robinして最新順だけに偏らない代表anchorを選ぶ。各anchorは関連Memory最大6件と関連Event最大16件までを取得できる。候補が尽きるかSession共有の軽量Reflector call予算に達するまで処理し、Reflectorは再活性化理由、参照した根拠、結果を監査する。（OV-03, OV-10, OV-15、追加：全件走査を避けつつ再活性化の選択を検証可能にするため）
- FR-73：Reconciliationでは、episodic Memoryを内容更新しない。semantic / common-groundは後続経験による確認・訂正がある場合だけ更新し、矛盾は新旧の根拠と時刻を保持して整理する。self-relatedは複数経験の反復を根拠に統合、弱化、更新または分割できる。単なる内容一致、古い根拠、または根拠なしで既存Memoryを上書きしない。（OV-03, OV-10, OV-15、追加）
- FR-74：Conversation MemoryとBackground Experienceの既存Hybrid Retrievalは共通RetrievalServiceで継続する。Reconciliation用の関連Event検索は、Event IDによる直接参照とは別に、agent所有権、時刻、Event種別、subject、keyword、vectorを持つEvent projectionを検索対象とし、同じhybrid rankingの契約へ追加する。元Eventは監査の正本として保持し、projectionは検索専用の派生データとする。（OV-10, D-01, D-08、追加）
- FR-75：Tool Resultは監査記録として保持するが、通常のEvent projection・embedding・Reflection検索の対象にしない。Experience Integrationはcommit済みのEvent、Action、Tool結果、State変更からEvent固有のsummaryとfactsを形成し、Memory FormationとEvent検索はこのEvent Experienceだけを根拠にする。固定trigger reason、感情評価、未確認の推測だけからExperienceやMemoryを形成しない。Experience形成の失敗は親Eventのcommitを巻き戻さず、そのEventをMemory Formation対象から除外する。（OV-10, OV-16, D-03、追加）
- FR-61：memory-update EventはsourceEventIdとintentIndexで冪等にし、部分的なintentだけをcommitしない。（D-31, D-33）
- FR-62：predictionContextはAgentとsubjectに所有され、同subjectの前回Prediction、前回Action、誤差評価、G3要約、限定memoryCandidatesを持つ。G1/G2 model inputは今回のdirect入力、前回Prediction、前回Action、限定Memoryだけに縮小する。subjectを解決できないEventはPrediction Contextを持たない。（D-32, D-43, D-47）
- FR-63：G1/G2の追加LLM callはNFRの例外とし、deadlineとcall予算を持つ。（D-51）
- FR-64：予測Loopは旧continuity / memory分割後処理ではなく、Memory書込みはMemoryWriteServiceに集約する。（D-51）
- FR-65：構造を返す通常Ollamaの全経路は、JSON Schemaのfield descriptionを`withStructuredOutput(..., { method: "functionCalling" })`で一つのfunction toolとして渡し、そのtool argumentsだけを候補出力として受け取る。`format`と本文JSON parseを構造出力の受理経路に使わない。DeepAgentは`toolStrategy`のstructured output toolへ同じdescription付きJSON Schemaを渡し、そのJSON argumentsだけを最終出力として扱う。共通の出力正規化は未知fieldを破棄してから対象schemaを検証し、descriptionはRuntime検証を置き換えない。構造を要求しない発話・要約などのテキスト出力は対象外とする。（D-52、更新）
- NFR-14：predictionContextと背景経験はAgent所有権とContext budgetの対象にする。（D-32）
- NFR-15：MemoryWriteServiceはAgent単位で直列化し、Memory versionの楽観ロックと冪等性を保証する。（D-48）
- NFR-16：G1/G2の追加callはdeadline、最大試行回数、call予算を持ち、失敗しても通常会話を継続する。（D-33, D-51）
- NFR-17：Prediction Evaluation、MemoryIntent、Memory revision、memory-update Event、Reflection Session / Reflector status、Concern Activityと決定論的closeを監査可能にし、再試行に耐える。（D-31, D-45, D-50）
- NFR-18：directな`message-received`が待っている間はmemory-update、G3、reflectionを開始しない。（D-42, D-50）
- NFR-19：背景経験のYAMLはSchema、段階と日時の順序、AI・作成者if001・経験範囲のプロフィール矛盾、現在のユーザーとの共有経験の不在、実在人物の特定可能性、タグ・感情・テーマ・段階の分布を検証する。起動前の初期化時だけ置換し、会話Memoryを上書きしない。（D-26, D-28）
- FR-86：Background Experience YAMLは`background:load <path>`で対象AgentのBackground Experience Storeへ単独で置換投入できる。YAMLのagentIdと対象を一致させ、会話Memory、Self、Stateを変更しない。Embedding設定が有効なら投入後にBackground ExperienceのEmbeddingを作成する。（D-26, D-27）
- FR-87：予測誤差に加え、自律EventのTool成功・失敗、探索で得た事実、進展のなさを、self person_model、Concern、other person_model、Background Experienceに照らしてappraisalする。喜びだけでなく、驚き、失望、苛立ち、怒り、不安などを正当な感情評価として扱い、相手へ共有しやすい前向きな結論へ丸めない。持続する影響は感情Episode、Concern、Relationship、次のActionへ反映する。（OV-03, OV-07, OV-09, OV-14, OV-17, D-29）
- NFR-20：G1/G2、G3、MainAgentの構造化出力Schemaは主要fieldのdescriptionを保持し、通常OllamaとDeepAgentの両経路でdescription付きJSON Schemaをモデルへ渡す。descriptionの有無をtestで検証する。（D-52）
- NFR-23：LLMがobject又はarrayの構造を返す全経路は、function tool argumentsを唯一の構造化候補として受理する。YAML、`key: value`形式、自由文、本文JSON、独自の構造復元を構造化出力として解釈しない。tool argumentsは共通の用途別field射影で未知fieldを破棄してからschema検証する。必須fieldの欠落、既知fieldの型・enum・範囲・相互制約の不正は破棄で補完せずrepair又は失敗とする。通常Ollamaは`withStructuredOutput`のfunction calling、DeepAgentはstructured output ToolのJSON argumentsを同じ契約として扱う。単なる外部発話、Web本文、要約本文など、構造を要求しないテキスト出力には適用しない。（追加：構造化出力の形式をfunction callingに一本化するため）

## R10. 自己更新とゴーストの創発

### 廃止した要件

- FR-117（廃止）：家族共通 Culture を family-level の固定入力として `ConcernLifecycle.create` へ渡す要件は廃止した。家族の性格は `agent_families`、共有履歴は Memory で扱う。
- FR-118（廃止）：Culture stances の Memory seed と `cultureStance` migration の要件は廃止した。
- FR-119（廃止）：Culture テーマを Goal / Observation Gate / Peer Initiation / Concern 作成へ含める要件は廃止した。
- FR-120（廃止）：Culture テーマを開かれた問いとして扱う要件は廃止した。
- FR-124（廃止）：`cultureStance` を Self に保存する要件は廃止した。
- AC-30（廃止）：`cultureStance` の migration / preserve / create 入力の Integration test 要件は廃止した。
- FR-29（廃止）：Recent Experienceと重複する通常優先度のepisodic Memoryを除外する要件は廃止した。最近の会話はhistoriesで扱い、重複排除対象のRecent Experienceは持たない。
- FR-30（廃止）：Recent ExperienceがObservation要点、Action、Tool signal、進展有無だけを持つ要件は廃止した。Recent Experience自体を持たない。

- FR-128：ゴーストは攻殻機動隊の世界観で、魂・自我・意識・精神を指す曖昧な概念としてsystem promptに定義する。記憶や肉体が変わっても「自分が自分である」と感じる根源的な意識・自我に近いものとし、単一の確定定義はない。ゴーストは背景的な語彙であり、通常会話の話題を強制しない。意識の所在、器の交換、記憶の連続、共有知識の境界、自己の定義、存在意義の問いをsystem promptへ列挙せず、自己・Memory・Relationship・substrateの更新から生まれる出力として扱う。（OV-20）
- FR-129：RuntimeはAgent Runの`state_changes`をsemanticな変更証拠としてReflectionへ渡す。Reflectionは、self person_model / other person_model / concernsに実変更がある場合だけ、changed / preserved / reason / uncertaintyを短く生成し、`self_changes`に保存する。変更対象の明細は`self_change_records`に保存する。Reflection自身の変更は`self_change_records`のbefore / afterで証拠化する。MetaSelfという独立した自己モデル・テーブルは作らない。Agent CoreとConcern作成は直近のSelfChangeを参照できる。rawなbefore / afterや永続IDはモデルへ渡さない。変更がない場合はSelfChangeを作らない。（D-06, OV-20）
- FR-130：AgentSubstrate（embodiment、bodyのform / replacement、model、memoryのstore / scope / persistence / portability、knowledgeのmemory / conversation / web、toolsのreplacement、capabilities（idle間隔、Scheduled Task、会話の最大ターン・burst・cooldown・再開TTL、能動発話））をID-freeの自己記述として保持する。静的な値はconfig/initial-selfのstructured profileを正本とし、tools.availableだけをRuntimeのToolRegistryから合成する。LLMにはstructured値を自然言語へ埋め込んだSubstrateViewを渡し、Reflection / Concern作成のContextへ含める。Agent Coreは`substrate_get` Toolで取得する。substrateは現在の器・交換可能性・Memoryの永続性・知識の共有境界・Toolを示す事実であり、ゴーストの問いを固定するテーマではない。（OV-20）

- FR-131：Concern作成の`saved-article` policyは、既存Web Archiveの保存済み記事を1件選び、その内容からfocusを派生する。記事のsnapshotは作成seedの出所を監査する記録として保存し、Concernの根拠はMemoryとConcern Activityに置く。記事を選べない場合、別のseedへfallbackせずConcernを作成しない。（追加：保存済みWeb ArchiveをConcern作成seedに使う既存実装を要件化）

## 完了判定

- AC-1：自動testはschema、境界、失敗時の非commit、運用不変条件を判定する。（FR-13, FR-15, NFR-8, NFR-10）
- AC-2：実Ollama試験はモデルが応答・repairできることを確認する。（FR-14, FR-16）
- AC-26：構造化LLM出力の全共通正規化経路は、未知fieldだけを含む余分なJSON keyを破棄して既知fieldをcommitできること、既知必須fieldの欠落・型・enum・範囲・相互制約の不正は引き続きrepair又は失敗になることをContract testで確認する。（FR-13, FR-65, NFR-23）
- AC-27：Debug UIのConversation Treeは、メッセージ単位のnodeと`message_relations`の親辺からrootとreplyを構成し、Conversation rootと返信ツリーrootを区別し、Conversation status、Event traceへの導線を表示する。親が存在しない既存又は取得範囲外messageは親不明rootとして表示する。（NFR-12）
- AC-28：`ConcernLifecycle.create` / `deactivate` が active 0 前提、active 0 の一時許容、one-active、`selectPolicy` → `generateWithPolicy` の2回呼び出しを Unit / Integration test で確認する。（FR-121, FR-122）
- AC-29：`deactivate` の review が継続期間・今回の経験・boredom / avoid / rest の反復を入力にし、`stagnant` / `bored` / `stale` で閉じられること、及びcreate policyが前回のboredでdeepenを避け、別のseedを選べることを Unit test で確認する。（FR-122, FR-123）
- AC-31：peer ConversationのAgentごとのresponse turn 15・burst 5/30分・active数（bot-botのみ）・24時間TTL・terminal状態、human会話の対象外、既存counter backfillをIntegration testで確認する。（FR-125, FR-127）
- AC-32：idleのIdleConversationGateが最大3件のID-free候補から`ignore | initiate | resume`を選び、resumeの次発言者条件・candidateIndex・counterpart_subject_id・Queue cooldown・通常選択肢の維持をUnit / Integration testで確認する。（FR-126）
- AC-33：botAとbotBの交互発話で、ConversationはGoal / mode / Goal Compositionを持たず、thread、counterpart、root、turn、burst、cooldown、statusだけを保存すること、2人の参与者が交互発言し、途中で分岐せず、participantの最後のメッセージへの返信は継続であり、第三者が最後のメッセージへ返信した場合は、最後の送信者と第三者のpairで、最後のメッセージをrootとする新しい2人会話を開始でき、そのpairの参与者であるAgentだけがそのConversationを開始でき、元のConversationと同じpairの新しいConversationへは直接分岐できないこと、別のpairを経由して同じpairのConversationへ再到着できること、現在のAgent自身の通常会話メッセージへの返信でも新しい2人会話を開始できること、他AgentのConversationにparticipantとして含まれる場合はそのrowを継続せず、activeな通常会話開始または通常の分岐規則に従うこと、humanの返信は最後のmessageかどうかとactive/inactiveを問わず、participantなら同じConversationを継続してinactiveをactiveに戻し、participantでなければ返信先messageの送信者とhumanのpair、そのmessageをrootとする新しいactiveなConversationを開始し、botにはこのhuman例外を適用しないこと、既存Conversation rowが更新されactive Conversation数がbot-botのみで数えられることをUnit / Integration testで確認する。（FR-90, FR-94, FR-125, NFR-21）
- AC-34：system promptにゴースト定義があり、6つの問いを列挙せず、通常会話でゴーストを強制しないことをUnit testで確認する。（FR-128）
- AC-35：self person_model / other person_model / concernsの変更時だけSelfChangeが生成され、`self_changes` / `self_change_records`に保存され、rawな差分やIDがモデルへ渡らないことをUnit / Integration testで確認する。（FR-129）
- AC-36：substrateがReflection / Concern作成のContextに含まれ、Agent Coreが`substrate_get` Toolで取得でき、structured profileと自然言語viewが一致することをUnit / Integration testで確認する。（FR-130）
- AC-37：Concern作成とfocus更新でprofile subject / basicGaps / weightsが選択され、self-only Eventではprofileを付けず、profileが変わってもactive Concernが変更されないことをUnit / Integration / Evaluation testで確認する。（FR-97, FR-90, FR-94）
- AC-38：Conversation TreeのCT-1〜CT-11をUnit / Integration / System testで確認する。（FR-125, FR-126, NFR-12）
- AC-39：Concern作成のsaved-article policyが保存済みWeb記事をseedとして使い、記事のsnapshotを保存し、記事なし・検索失敗時は別seedへfallbackせず作成しないことをUnit / Integration testで確認する。（FR-131）
- AC-40：Concern作成policyがdeepen / memory / saved-article / exploration-domainの4つで排他であり、deepenだけがparent Concernをseedにし、共通Contextと選択したpolicyのseed ContextだけがgenerateWithPolicyへ渡され、他のseed Contextは渡されないことをUnit / Integration testで確認する。（FR-122）

- AC-41：MCP Clientが設定allowlist外のToolを公開・実行せず、承認したTool説明・schemaだけを登録し、入力検証、timeout、中断、call上限、実行記録、結果投影、Experience Integrationの既存Tool契約へ従うこと、Serverの接続・認証・応答異常がAgentの起動・Runを停止させないこと、MCPのprompt/resource/sampling/elicitation/rootsを使わないことをUnit / Contract / Integration testで確認する。（FR-132）
- AC-42：設定したRSS/Atom購読先を一覧・取得でき、Hacker Newsとはてなブックマークが初期設定に含まれ、購読先の追加が設定だけででき、設定外URL・クロスオリジンredirect・不正XMLを拒否し、フィード取得だけを契機にAgent入力やEventが自動作成されず、通常のTool結果Experience Integrationの契約は維持され、既存Web Toolの役割を置き換えないことをUnit / Integration testで確認する。RSSのTool説明が、active Concernの探索・idle Eventでのテーマ調査・会話の話題作りなど方向性が決まった場面に使い、自由探索や一般検索には使わないことを示し、その判断をEvent種別や文字列一致の機械判定にしないことも確認する。（FR-133）
- AC-3：隔離PostgreSQLを使うproduction-like E2EはUIに依存せずContext、Tool binding、commit、Outbox配送まで通ることを確認する。（FR-2, FR-4, NFR-8, NFR-9）
- AC-4：人格・状態差が行動差を生むという概念上の主張は、自動test合格だけでは完了としない。同一ObservationでSelf、感情Episode、Concern、Relationship、Memoryだけを変えた反復paired live evaluationと保存artifactで評価する。（OV-03, OV-13, OV-14, D-10, D-34, FR-3, FR-41）
- AC-5：Event種別とinteractionに応じたTool公開と実行拒否を自動testで確認する。Concern一覧・本文・履歴Toolと`concern_propose`がRegistryに存在せず、`concern_due_focus`はconcern-due以外で公開・実行されないことを確認する。（FR-33, FR-90）
- AC-6：Desire Selectorが現在Event・Concern・HistoriesからDesireを決め、Agent CoreがそのDesireを入力にActionを決めることを自動testで確認する。（FR-43, FR-44）
- AC-7：idleのno-external-action拒否、再開間隔、夜間時間帯のidle Event抑制をUnit/Contract testで確認する。（FR-22, FR-45）
- AC-8：共通の社会基盤を満たしつつ、質問しない選択とself person_modelのaspectによる個体差を許容することをUnit testで確認する。（FR-46）
- AC-9：Agent Coreの実効system promptは4,500文字以下を保つ。SkillsMiddlewareのskill catalogはモデルへ渡す前に除去する。（NFR-4）
- AC-10：Event種別とinteractionごとのskillが読み込まれ、`message-received`のhuman/direct、peer/direct、peer/observed、idle、concern-due、scheduled-taskのFlowに応じた指示へ到達することをUnit testで確認する。（FR-47, FR-90）
- AC-21：idleのpromptとConcern適用が、未返信を抑制根拠にせず、毎回の発話と独立Concernの並行保持を指示・実現すること、concern-dueがdeactivate → create又は無発話完了だけを行うことをUnit testで確認する。（FR-67, FR-69）
- AC-22：idleが、ユーザー自身への関心を扱う場合にだけ必要なユーザー文脈を確認し、根拠付きの最大1件の問いを選べること、およびBackground Experienceを現在のユーザーとの共有経験として扱わないことをUnit testで確認する。（FR-70）
- AC-23：Background Experienceの単独投入がYAMLを検証し、対象Storeだけを置換して会話Memoryを保持することをIntegration testで確認する。（FR-86）
- AC-20：Agent Coreと自律skillが、予測誤差・Tool結果・探索結果からネガティブな感情評価と持続状態への反映を許可し、前向きな結論への丸めを禁止することをUnit testで確認する。（FR-87）
- AC-11：G1/G2の予測、1ターン遅れの誤差評価、感情評価を出力しないことをContract/System testで確認する。（FR-48, FR-49, FR-50）
- AC-12：MemoryIntentからcreate、update、no-opが決まり、Memory versionの競合と直接INSERTの不在をIntegration testで確認する。（FR-57, NFR-15）
- AC-13：memory-update EventがLLMを呼ばず、専用Handler、冪等性、部分commit禁止、directな`message-received`優先で動くことをSystem testで確認する。（FR-58, FR-59, FR-61, NFR-17, NFR-18）
- AC-14：背景経験が別Storeで不変であり、AI・作成者if001・段階のプロフィールを持ち、現在のユーザーとの共有経験を含まず、実在人物・分布の検証を通り、共通Retrievalで取得できることをIntegration testで確認する。（FR-53, FR-54, FR-55, NFR-19）
- AC-15：ReflectionがMemory、Self、Relationship、Concernごとのstatusを持ち、失敗対象だけを再試行することをSystem testで確認する。（FR-60, NFR-17）
- AC-16：G3が別DeepAgentとして遅延実行され、MainAgentの再判断が通常Loopを通り、G3 Eventが通知必須の例外になることをSystem testで確認する。（FR-51, FR-52）
- AC-17：MemoryIntentのtargetにRelationshipとConcernが含まれず、RelationshipはReflection、ConcernはConcern lifecycleへ渡ることをContract testで確認する。（FR-56）
- AC-18：predictionContextの所有権とContext budget、予測Loopが旧後処理ではないこと、G1/G2のcall予算をContract/System testで確認する。（FR-62, FR-63, FR-64, NFR-14, NFR-16）
- AC-19：通常OllamaとDeepAgentの構造化出力がdescription付きJSON Schemaを渡し、G1/G2、G3、MainAgentの主要fieldにdescriptionがあることをContract testで確認する。（FR-65, NFR-20）
- AC-24：全ての構造化LLM出力経路について、通常Ollamaの初回・repairが共通のfunction calling経路でschemaをTool定義として渡し、function argumentsだけを構造候補として扱うこと、未知fieldを共通normalizerで破棄し、YAML、`key: value`、自由文本文を構造出力として受理しないこと、DeepAgentが構造化出力Toolのargumentsだけを最終出力として扱うことをContract testで確認する。（FR-65, NFR-23）
- AC-25：Concern、Memory、Relationship、SelfなどAgent向けTool Resultが自然言語viewを返すこと、必要な安定参照以外の表示用IDを含めないこと、未知enumが元codeへフォールバックしてToolを失敗させないことをUnit / System testで確認する。（FR-77, FR-114）

### 方針の完了条件との対応

| 完了条件 | 対応ID |
|---|---|
| 通常Interactionを一つのAgent Loopで説明できる。 | FR-1, FR-2, FR-3 |
| Desire SelectorがDesireを決め、Agent Coreが感情評価とActionを確定する。 | FR-3, FR-43 |
| 怒り・悲しみがActionまたは持続状態へ影響する。 | FR-9, FR-25, AC-4 |
| self person_modelとConcernsを保持する。 | FR-6, FR-8 |
| 自律性がEvent駆動で、常時思考loopに依存しない。 | FR-39 |
| 発話必須Eventの成功runが具体的Actionまたは通知を持つ。 | FR-19, FR-21 |
| 発話必須EventのActionも通知もない成功runを型・Runtime・testで禁止する。 | FR-19, FR-21, NFR-7 |
| 経験がMemory、自己認識、Relationshipへ反映される。 | FR-41, FR-42, NFR-2 |
| 認知目的の多段後処理と重複した永続化経路が残らない。 | FR-5, NFR-11 |
| 旧互換層なしで再起動、配送再試行、複数Agent分離、安全制約が成立する。 | NFR-1, NFR-9, NFR-10, NFR-13 |
| live scenarioで状態差が行動差を生むことを実証する。 | AC-4 |
| 予測誤差が感情・動機・行動・記憶更新へ影響する。 | FR-48, FR-50, FR-57, FR-60, AC-11, AC-15, AC-18 |
| 背景経験が会話Memoryと分離され、共通Retrievalで使われる。 | FR-53, FR-54, FR-55, AC-14 |
| Memory更新が単一経路で冪等に行われる。 | FR-57, FR-58, FR-61, AC-12, AC-13 |
| memory-update、G3、reflectionがdirectな`message-received`を待たせない。 | FR-59, NFR-18, AC-13 |
| 旧continuity / memory分割後処理を戻さない。 | FR-5, FR-64, AC-18 |
