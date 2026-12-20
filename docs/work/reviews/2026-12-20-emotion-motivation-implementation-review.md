# 感情・動機モデル実装レビュー

日付: 2026-12-20

対象:

- [感情の概念整理](../../note/2026-12-19-emotion-concept.md)
- [動機・感情・社会性・substrateのモデル](../../note/2026-12-19-motivation-emotion-sociality-model.md)

## 結論

Agentが取りうる範囲のActionは、テキスト応答、`no-external-action`、Tool利用、自分のScheduled Task予約に収まっており、身体行動や相手の内部状態の直接操作は入っていない。Eventから感情、注意、Desire、Action、表れ方、次のEventへ戻る基本ループも存在する。

一方、設計メモの関数定義と比べると、次の入力経路が実装されていないか、部分的である。

- 感情EpisodeからConcern Review / Concern作成への入力
- Prediction誤差から感情評価への入力
- `R_t`の全体像と、`R_t`から感情評価への入力
- `G_t`（SelfChange、substrateの連続性）からDesire / Attentionへの入力
- `F_attn`のMemory / 履歴、直接のSelf / Relationship入力
- SelfChangeへのRelationship変化とsubstrateの入力

また、実行時の二重加算、残響の扱い、対象IDの解決範囲、Event時間の進み方に具体的な差がある。

## ループの対応状況

| ループ | 状態 | 内容 |
|---|---|---|
| Event → Emotion | 一部 | Agent Core評価、ProcessState評価、減衰、解消はある。Prediction誤差と完全な`R_t`が評価へ入らない |
| Emotion → Attention → Desire | 一部 | Concern、感情、sociality、報酬、Predictionの候補はある。`G_t`、Memory、直接のSelfは候補生成に入らない |
| Desire → Action | あり | Desire SelectorがDesireを決め、Agent CoreがActionを選ぶ。RelationshipはTool取得 |
| Action → 表れ方 | 一部 | 対象一致と抑制はある。対象一致があると他所の残響を落とす |
| Action → 次のEvent | あり | 応答、Scheduled Task、Tool結果から次の判断へ戻る。一部のcommit経路でEvent時間の減衰が進まない |
| Emotion → Concern | なし | Concern Review / 作成にEmotionEpisodeが入力されない。逆方向のConcern終了 → 感情解消だけがある |
| Concern / Self / Relationship → 長期状態 | 一部 | Reflectionで更新する。SelfChangeがRelationship変化とsubstrateを入力にしない |
| メタ認知 → Desire | なし | SelfChangeとsubstrateはAgent CoreのToolで読めるが、Desire SelectorとAttentionCandidateの入力にない |

## 具体的な差分

### 1. 感情からConcernへの経路がない

設計メモは`C_{t+1}=F_C(C_t, E_{t+1}, Experience_t, Reflection_t)`とし、感情の反復や強度がConcern Review、Reflectionを経てConcernへ反映される経路を置いている。

実装では`ConcernReviewInput`、Concern Review prompt、Concern作成Context、Reflection InputにEmotionEpisodeがない。Concernへ感情が届くのは、現在DesireやMemoryの自然言語に混ざる間接経路だけである。Concern終了時に感情を解消する逆方向は実装済み。

- `src/application/concern-deactivation.ts`
- `src/infrastructure/agent/concern-deactivation-model.ts`
- `src/application/concern-create.ts`
- `src/application/reflection.ts`

設計上の閾値は未決でも、Episode入力経路自体がないため、閾値を決めても実装できない。

### 2. Prediction誤差が感情評価へ入らない

設計メモの支援ループは「次のDesire・appraisal」へ戻り、`F_E`は`R_t`を受ける。しかし`predictionContext`はDesire Selectorへ渡るだけで、Agent Coreのprompt viewからは除外されている。`applyEmotionEvent`とProcessStateもprediction errorを受け取らない。

Prediction誤差を感情評価に使うのか、Desire専用の補助信号に留めるのかを決める必要がある。現状は設計メモとIssue 256の決定が食い違っている。

- `src/infrastructure/agent/desire-selector-model.ts`
- `src/infrastructure/agent/deep-agent-harness.ts`
- `src/application/emotion-runtime.ts`
- `src/application/process-state.ts`

### 3. `R_t`が部分的で、感情評価へ届かない

現在の`rewardSignals`は、直近Rowの進展有無とRun失敗有無の2条件だけである。Prediction誤差、Tool単位の成功・失敗、停滞、Concernの満足・未解消、ProcessStateの反復・受け身・Tool実行量は、`R_t`としてまとめられていない。

さらに`rewardSignals`はAttentionCandidate生成にだけ渡され、`applyEmotionEvent`の評価入力には入らない。設計の「`R_t`から`M_t`と`F_E`へ渡す」に対して、`F_E`側が欠けている。

- `src/infrastructure/persistence/postgres-agent-context-loader.ts`
- `src/application/emotion-runtime.ts`
- `src/application/process-state.ts`
- `src/application/continuous-drive-attention.ts`

### 4. `G_t`がDesireとAttentionへ入らない

`F_M`は`G_t`（SelfChange、substrateの連続性の理解）を入力にする。しかしAttentionCandidateのsourceに自己変化・substrateはなく、Desire Selectorの入力にも`selfChange`と`substrate`はない。

SelfChangeとsubstrateはAgent CoreのToolで取得できるだけで、Agent CoreはDesireを決めない。そのため「メタ認知がConcernやDesireの材料になる」経路が実装されていない。

- `src/domain/contracts.ts`
- `src/application/continuous-drive-attention.ts`
- `src/infrastructure/agent/desire-selector-model.ts`
- `src/infrastructure/agent/deep-agent-prompt.ts`

### 5. `F_attn`の入力が不足している

AttentionCandidateの入力はprofile、名前、基本情報、person-depth、Concern、EmotionEpisode、報酬、Predictionだけである。`F_attn(M,C,E,S,P)`にあるMemory・履歴・Predictionの本格的な候補化がなく、MemoryはDesire Selectorだけに直接渡る。Selfの境界やRelationshipの修復を候補化する経路もない。

- `src/application/continuous-drive-attention.ts`
- `src/infrastructure/persistence/postgres-agent-context-loader.ts`
- `src/infrastructure/agent/desire-selector-model.ts`

### 6. SelfChangeがRelationship変化とsubstrateを受け取らない

メタ認知のループは、Self / Relationship / Concernの変化とsubstrateの連続性をSelfChangeへ渡す。現在SelfChangeを作る条件は`state_changes`の`self`と`concerns`だけであり、Relationship更新は`state_changes`に記録されない。SelfChange Reflectorの入力にsubstrateもない。Reflectionの読み取りToolにも`substrate_get`はない。

- `src/application/reflection.ts`
- `src/infrastructure/persistence/postgres-reflection.ts`
- `src/infrastructure/agent/reflection-harness.ts`

### 7. ProcessStateとAgent Coreの感情評価が二重加算され得る

`applyEmotionEvent`はAgent Coreの`appraisals`と`processAppraisals`を順に同じEpisodeへ加算する。同じ感情・対象・原因なら`addAppraisal`が既存強度へ加算する。二重化を防ぐのはpromptの指示だけで、Runtimeの検査がない。

- `src/application/emotion-runtime.ts`
- `src/application/process-state.ts`
- `src/infrastructure/agent/deep-agent-prompt.ts`

### 8. 対象一致の感情があると残響が落ちる

expressionPolicyは、対象一致Episodeが1件でもあれば`available`全体ではなく`matching`だけから最強の1件を選ぶ。そのため、一致する怒りがあると、別対象の残響が語調から消える。設計の「感情は同時に存在し、別の相手への応答に残響が漏れる」と合わない。

対象一致の判定も、現在のEvent subject、self、condition付きConcernだけで、activity、future、situationの感情を現在対象として扱えない。

- `src/application/desire-selector.ts`
- `src/infrastructure/agent/desire-selector-model.ts`

### 9. Eventをまたいだsubject感情の解消に制限がある

`resolveEmotionTargetId`は現在のEventのsubject、active concern、self、eventだけを解決する。targetIdを持つsubject Episodeは、別の相手とのEventからlabel照合で解消できない。Relation subjectのIDは`otherPersonModels`にあるが、現在のEvent subjectとして渡されない。

- `src/application/emotion-runtime.ts`
- `src/application/agent-runtime.ts`
- `src/domain/emotion.ts`

### 10. Gateが残響の元のtargetLabelを露出する

概念上、残響は対象を持たない。Agent CoreとDesire Selectorのviewはresidualから対象を落とすが、Idle Conversation GateとPeer Initiation Gateのpayloadは`episode.targetLabel`をstatusと一緒に渡す。Gateの判断が、残響の元の対象を現在の開始対象として扱う可能性がある。

- `src/infrastructure/agent/idle-conversation-gate-model.ts`
- `src/infrastructure/agent/peer-initiation-gate-model.ts`
- `src/domain/emotion.ts`

### 11. Event時間の減衰が一部のcommit経路で進まない

`applyEmotionEvent`はAgent Coreを通る通常のEventで呼ばれる。返信先がinactive、peer会話容量超過、Gateがignoreした観測などの経路はEmotionEpisodeを更新せずにcommitする。Event単位で減衰する設計なら、これらのEventを経験時間に入れない理由を明示する必要がある。

- `src/application/agent-runtime.ts`
- `src/application/emotion-runtime.ts`

### 12. 時間モデルの未実装部分

未来の接近、未解消原因の維持、ルミネーションによる増加は実装されていない。現在はEventごとの一律減衰と、明示的な再appraisalだけである。設計メモでは具体的な表現を「実装時に決める」としているため、設計違反というより未実装の設計項目として扱う。

- `src/domain/emotion.ts`
- `src/application/emotion-runtime.ts`

### 13. Agent Coreの評価にRelationshipとConcernが直接入らない

`F_E`は`C_t`と`S_t`を入力にし、`F_A`も`S_t`を受ける。Agent Coreのprompt viewにはSelfは入るが、`otherPersonModels`と現在のstate・active Concernは入らない。RelationshipとConcernは`relationship_search` / `concern_get`のTool取得に限られ、Relationship Toolはownerまたは現在のEventの相手を対象にしている。

現在のEventの相手についてはToolで補えるが、第三者とのRelationship変化をAgent Coreの評価・Actionへ直接反映する経路はない。Tool経由の入力を設計として認めるなら、`F_E` / `F_A`の入力仕様にTool取得を明記する必要がある。

- `src/infrastructure/agent/deep-agent-harness.ts`
- `src/infrastructure/agent/deep-agent-prompt.ts`
- `src/infrastructure/tools/agent-context-tools.ts`
- `src/infrastructure/agent/desire-selector-model.ts`

## 実装できていると確認したもの

- Actionの範囲は`respond`、`no-external-action`、Tool、Scheduled Taskに限定されている。物理行動や相手の内部状態の直接操作はない。
- 身体を持たない制約、Tool結果の捏造禁止、予約の制約はpromptにある。
- EmotionEpisodeの対象・原因・発生源・複数感情・減衰・解消・残響の基本構造がある。
- 全active / residualをRuntime更新に使い、model viewを12件に絞る修正は入っている。
- Concern終了時に、そのConcernを対象にしたactive Episodeをresidual/endedへ移すtransactionがある。
- 現在のEvent subject、self、concern、eventのtargetId付与はある（activity、future、situationはlabel）。
- 応答結果、Scheduled Task、Tool結果から次のEvent・判断へ戻る経路はある。
- Tool結果は同一Run内で扱われ、別Eventとして捏造しない既存設計に沿っている。
- 新しい`M_t`、`R_t`、MetaSelfの保存tableやモジュールは追加していない。

## 推奨順序

1. EmotionEpisodeをConcern Review / 作成 / Reflectionへ渡す経路を決めて実装する。
2. Prediction誤差と`R_t`を感情評価へ渡すかを決め、設計メモとIssue 256の記述を揃える。
3. SelfChange / Relationship / substrate / `G_t`の接続を実装する。
4. 二重加算、残響の脱落、GateのtargetLabel、Event時間の抜けを修正する。
5. 非現在subjectのtargetId解消と、未来接近・未解消原因の時間モデルを設計する。
