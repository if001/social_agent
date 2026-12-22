# 感情・動機モデル実装レビュー（Issue 376〜383後）

日付: 2026-12-20

対象:

- [感情の概念整理](../notes/2026-12-19-emotion-concept.md)
- [動機・感情・社会性・substrateのモデル](../notes/2026-12-19-motivation-emotion-sociality-model.md)

## 結論

Issue 376〜383で、EmotionEpisodeからConcern・Reflection・Attention・Desire・感情評価へ戻る主要な経路、targetId/alias解決、残響の扱い、Event時間、未来接近は実装された。Agentが直接行えるActionも、テキスト応答、`no-external-action`、Tool利用、Scheduled Task予約の範囲に収まっている。

一方で、現在の実装は設計どおりの閉ループをまだ十分に保証していない。特に、Agent CoreのAction範囲とpromptの不一致、scheduler EventのtargetKind欠落、SelfChange/Self Reflectionのpromptとskillの不一致、R_tの進展signalが本番で生成されないこと、Relationship Toolがidle/peer相手を解決できないことが残っている。

## 高

### H1. Agent Coreのpromptが実行可能なAction範囲を狭めている

`deep-agent-prompt.ts` は「通常はrespond」「prediction-g3-resultだけがno-external-action」と説明している。しかし `FinalActionSchema` はpeer/directとpeer/observedでも条件付きでno-external-actionを許し、runtimeが拒否するのはidleだけである。`skills/response`も同じ狭い説明になっている。

また、`concern-formation`のskillは発話材料がなければrespondと案内するが、runtimeはconcern-formation EventでAgent Coreを呼ばずにConcernLifecycleへ回す。

影響: F_Aで感情・社会性・境界を理由に発話を控える選択肢がprompt上なくなり、Action範囲と実行時の入出力が一致しない。

- `src/infrastructure/agent/deep-agent-prompt.ts`
- `src/domain/contracts.ts`
- `src/infrastructure/agent/deep-agent-harness.ts`
- `skills/response/SKILL.md`
- `skills/concern-formation/SKILL.md`

### H2. scheduler EventのtargetKindがAgent Coreへ届かない

Schedulerは内部Eventに`targetKind`を入れるが、`sourceType`を入れない。`modelObservationForAgentCore`は`source.type === "scheduler"`のときだけ`targetKind`を残すため、scheduler由来のidle/concern-formation/concern-due、scheduled-task、G3結果などでは、Agent Coreのobservation.content.targetKindが消える。

影響: `isIdleEvent`がfalseになり、`resolveEventSkills`もskillを選べない。promptの「event.kindとobservation.content.targetKindでskillを読む」手順が成立しない。

- `src/application/scheduler.ts`
- `src/infrastructure/persistence/postgres-agent-context-loader.ts`
- `src/infrastructure/agent/deep-agent-harness.ts`
- `src/infrastructure/agent/deep-agent-prompt.ts`

### H3. SelfChangeとSelf Reflectionのpromptが実際のskill/schemaと合わない

- `targetedReflectionSystemPrompt`は全Reflection targetに`skill_read name=reflection-${target}`を要求するが、`reflection-self-change` skillは存在しない。
- Self Reflectionのsystem promptは入力を`currentSelf`と書くが、実入力は`self`。
- Self Reflectionのrepair promptは出力に`evidenceMemoryIds`を要求するが、`SelfReflectorOutputSchema`は`self`だけを持つ。repairに従うとschema検証に失敗する。

影響: SelfChange targetの初期skill読込が失敗する。Self targetはrepairの指示と厳密schemaが矛盾する。

- `src/infrastructure/agent/reflection-harness.ts`
- `src/application/reflection.ts`
- `skills/reflection-self/SKILL.md`

### H4. R_tの「進展」signalが本番で生成されない

LoaderはR_tの進展signalを`state_changes`の`target=concerns`行から作る。しかし本番の`PostgresRuntimePersistence.commit`は常に`changes: []`を渡し、`state_changes`へ行を書くのは`event-transaction.ts`のその配列だけである。そのためproductionでは`progress_changed`が常にfalseになり、`進展した経験` signalはUnit test内でしか発生しない。

また、`R_t`の設計上の入力元であるExperience Integrationの結果、Concern Reviewの満足・未解消、Experienceの進展が直接は読まれていない。

影響: F_M/F_Eへ渡るR_tが、設計より「失敗・Tool失敗・ProcessState・予測誤差」に偏る。

- `src/infrastructure/persistence/postgres-runtime-persistence.ts`
- `src/infrastructure/persistence/postgres-agent-context-loader.ts`
- `src/infrastructure/persistence/event-transaction.ts`
- `src/application/continuous-drive-attention.ts`

### H5. Relationship Toolがidle/peer起点の相手を解決できない

`relationship_search`は`userMainSubjectId`に固定されている。`interaction_context_get`はEvent actorを探し、見つからなければ直近のhuman actorを使う。Schedulerが作るidle/peer開始Eventにはactorがないため、peer相手のRelationshipではなくowner userを見てしまう。Peerのmessage-receivedはEvent actorから解決できるが、idle再開・peer initiation・SelfChangeのRelationship確認では現在のpeerを取得できない。

影響: F_A/F_EのS_t（Relationship）が、idle/peer起点のループで現在の相手を参照できない。

- `src/infrastructure/tools/agent-context-tools.ts`
- `src/infrastructure/persistence/postgres-agent-context-tool-repository.ts`
- `src/application/scheduler.ts`
- `skills/response/SKILL.md`

### H6. F_CのConcern更新と後継Concern作成にEmotionEpisodeが部分的にしか届かない

- Concern ReflectorはEmotionEpisode snapshotを受け取るが、focus/motiveKindsを実際に書き換える`ConcernUpdateGenerator`の入力には`emotionEpisodes`がない。
- ReflectionのConcern deactivate後の後継作成`#createAfterDeactivate`はsnapshotを渡さず、DBから現在のEpisodeを読み直す。
- post-eventのdeactivate後のcreateは、deactivate前の`emotionEpisodes` snapshotをそのまま渡す。deactivateでconcern対象Episodeがresidualへ移った後も、後継作成は旧active Episodeを見る。

影響: F_Cの「E_{t+1}をConcern更新に使う」経路と、close→successorの状態整合が部分的にしか成立しない。

- `src/application/concern-deactivation.ts`
- `src/infrastructure/persistence/postgres-reflection.ts`
- `src/application/agent-runtime.ts`
- `src/application/experience-integration.ts`
- `src/infrastructure/persistence/postgres-concern-creation.ts`

### H7. 非direct Eventで古いPrediction誤差がR_tに残る

Loaderは`subjectId`を持つEventで`predictionContext`を読み、古い`previousPrediction.output.predictionEvaluations`から`予測と違った出来事`を作る。runtimeが`beforeResponse`で置き換えるのはdirectなmessage-receivedだけである。idle、peer initiated、observed、prediction-g3-result、scheduled Eventでは、前回のdirect messageの誤差が新しいEventのR_tとして使われ続ける。

影響: Event単位の時間モデルに対し、現在のEventに対応しない予測誤差がAttentionとAgent Coreの感情評価へ入る。

- `src/infrastructure/persistence/postgres-agent-context-loader.ts`
- `src/application/continuous-drive-attention.ts`
- `src/application/agent-runtime.ts`
- `src/application/prediction-loop.ts`

### H8. 未解消原因の維持と「今回の評価は次Eventから効く」がprompt契約にない

Runtimeは同じ感情・対象・原因の再appraisalを加算し、今回のEmotion評価をAction後に反映する。しかしAgent Core promptは「今回のEventで生じた感情だけを返す」と述べるだけで、未解消原因を維持するために再評価してよい旨や、今回返す感情が現在のAction/表現に使われない旨を伝えていない。

影響: 未解消原因を維持するにはmodelが推測する必要があり、今回の出力感情を現在のActionの根拠にしてしまう余地がある。設計の「AssessmentはAction決定後、次Eventから効く」という閉ループとpromptが一致しない。

- `src/infrastructure/agent/deep-agent-prompt.ts`
- `src/infrastructure/agent/deep-agent-harness.ts`
- `src/application/emotion-runtime.ts`
- `src/application/agent-runtime.ts`
- `docs/work/notes/2026-12-19-motivation-emotion-sociality-model.md`

## 中

### M1. G3のfindings/evaluationsがR_tへ入らず、G3観測のcontentも消える

`buildRewardSignals`は`predictionEvaluations`だけを読み、`predictionContext.g3.findings/evaluations`はR_tにない。`predictionContext`全体はAgent Core promptへ入れないため、G3結果はDesireには届くが感情評価には届きにくい。またH2と同じ経路でG3 Eventのobservation contentが消えると、prediction-g3-result skillの入力も損なわれる。

- `src/application/continuous-drive-attention.ts`
- `src/infrastructure/persistence/postgres-agent-context-loader.ts`

### M2. R_tのinput元が設計の一覧と一致しない

設計はR_tの入力にExperience Integration、Concern Review、Tool結果を含める。実装は進展、Run失敗、Tool失敗数、ProcessState、Prediction誤差に限られ、Experience IntegrationとConcern Reviewの満足・未解消は独立したsignalになっていない。後段の設計メモは実装寄りに縮小されているが、上流の関数定義と一覧は広いままである。

- `docs/work/notes/2026-12-19-motivation-emotion-sociality-model.md`
- `src/application/continuous-drive-attention.ts`
- `src/infrastructure/persistence/postgres-agent-context-loader.ts`

### M3. Agent CoreとProcessStateの重複判定がcanonical target IDを使わない

重複防止は`targetKind`、`targetLabel`、`causeLabel`の文字列で行う。`addAppraisal`と既存Episodeの統合は`targetId`を優先するため、同じcanonical targetへの別名labelは両方加算され得る。設計の「同じ対象・感情・原因を統合」とID優先の対象同一性に合わない。

- `src/application/emotion-runtime.ts`

### M4. ProcessStateが所有する感情の説明がpromptで不足する

promptはProcessStateがboredomを作るとだけ説明するが、runtimeは受け身の会話への`anger`（situation）、Tool量が多い場合の`boredom`も作る。Agent Coreがこれらを知らないため、「ProcessStateと同じ感情を重複して返さない」指示を守れない場合がある。

- `src/infrastructure/agent/deep-agent-prompt.ts`
- `src/application/process-state.ts`

### M5. Residualの入力説明が実際のviewと矛盾する

Agent Core、Desire Selector、reflection-concern skillは、感情Episodeが「対象・原因」を持つと説明する。しかしresidualの`EmotionEpisodeView`はtargetKind/targetLabel/causeLabelを持たない。Modelがresidualへ対象や原因を補おうとする余地がある。

- `src/domain/emotion.ts`
- `src/infrastructure/agent/deep-agent-prompt.ts`
- `src/infrastructure/agent/desire-selector-model.ts`
- `skills/reflection-concern/SKILL.md`

### M6. FutureProximityがモデル入力に入らない

`futureProximity`はRuntimeの減衰保留には使われるが、Agent CoreとDesire Selectorのprompt/tool入力には入らない。設計のF_Eが未来接近を評価に使う経路を、model側からは利用できない。減衰保留だけが実装された形である。

- `src/domain/contracts.ts`
- `src/infrastructure/persistence/postgres-agent-context-loader.ts`
- `src/infrastructure/agent/deep-agent-harness.ts`
- `src/infrastructure/agent/desire-selector-model.ts`

### M7. Agent CoreのRelationship/Concern入力がTool依存のまま

`F_A`/`F_E`の`S_t`/`C_t`に相当する情報は、Relationship/ConcernのTool取得に限定される。現在のEventの相手とownerの範囲は文書化されたが、promptへ直接入るSelf以外の社会性入力は限定的で、第三者のRelationshipは自動的に評価対象にならない。Toolで取得する設計判断自体は許容できるが、ToolがH5の相手解決をできない状態ではループが閉じない。

- `src/infrastructure/agent/deep-agent-harness.ts`
- `src/infrastructure/agent/deep-agent-prompt.ts`
- `skills/response/SKILL.md`
- `src/infrastructure/tools/agent-context-tools.ts`

### M8. Reflectionのrelationship検出はstateChanges経由だが、SelfChange recordには反映されない

Relationship Reflectorの変更はReflectionInput.stateChangesへ`relationships`として記録され、SelfChange targetのtriggerにはなる。しかし`self_change_records`のcheck constraintが`self`/`concerns`だけなので、Relationship変更をSelfChangeの監査recordとして残せない。SelfChange本文には反映できるが、変更対象の監査証跡が欠ける。

- `src/infrastructure/persistence/postgres-reflection.ts`
- `src/infrastructure/persistence/schema.ts`

## 低

### L1. recipient省略時の既定配送先の説明が狭い

response skillとmodel-facing recipient説明は「Eventの発話元」とだけ書く。実際はRuntimeが束縛したConversationの相手、またはEventのreply target/default destinationへ配送する。idle/peer開始Eventでは「Eventの発話元」が正しい説明ではない。

- `skills/response/SKILL.md`
- `src/infrastructure/agent/deep-agent-harness.ts`
- `src/application/agent-runtime.ts`

### L2. 発生源のprompt説明が排他的な分類に読める

概念は発生源を排他的な箱ではなくタグとする。promptの「外部刺激: joy...、刺激: curiosity...」という並びは、modelが一つのsourceKindsだけを選ぶように読める。実際のschemaは1〜2件を許す。

- `src/infrastructure/agent/deep-agent-prompt.ts`
- `docs/work/notes/2026-12-19-emotion-concept.md`

### L3. 概念上のRelationship/norm targetが独立したtargetKindになっていない

概念の対象一覧は関係・規範を含むが、FR-9のtargetKindはsubject/self/concern/event/activity/future/situationの7種で、関係はsubject、規範はsituation等への暗黙の写像になる。要件ID上は許容された簡略化だが、概念文書と実装の対応を明記しないと対象identityの解釈がぶれる。

- `docs/work/notes/2026-12-19-emotion-concept.md`
- `src/domain/emotion.ts`

### L4. futureProximityの24時間閾値が設定ではなく固定値

未来接近の判定は24時間固定である。設計は具体的な表現を実装時に決めるとしているが、設定やEvent種別ごとの扱いはない。現状の判断を固定値として受け入れるか、設定可能にするかは決める必要がある。

- `src/infrastructure/persistence/postgres-agent-context-loader.ts`
- `src/application/emotion-runtime.ts`

## 実装できていると確認したもの

- EmotionEpisodeの対象ID、原因、発生源、減衰、残響、解消、Concern closeとの連携
- Event後のConcern Review/作成、ReflectionのConcern ReflectorへのEmotionEpisode入力
- Prediction誤差とProcessStateの重複加算防止
- AttentionCandidateのEmotion/Concern/PersonKnowing/Reward/Prediction/Memory/Self/Relationship候補
- 対象外の残響をexpressionPolicyから落とさないこと
- Idle/Peer Gateでの残響のtargetLabel非表示
- Agent Coreを通らないcommitのEvent時間減衰
- Scheduled Task接近時のfuture対象Episodeの減衰保留
- 既知subjectのcallName aliasによるEmotionResolution
- Agent Coreの物理Action禁止、他Agent状態の直接操作禁止、Tool/Scheduled Taskの範囲
- 新しい報酬table、M_t保存table、MetaSelfの不在

## 検証

- `tsc --noEmit`: 成功
- unit / contract: 446件中445件成功（1件は`config-lifecycle`。`config/initial-self/shiro.yaml`の`concern`値（0.35期待、実際0.2）の設定値差異）
- 各観点のレビューは、上記のコードと関連テストを確認して作成した。
