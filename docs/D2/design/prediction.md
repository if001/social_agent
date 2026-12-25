# 予測・予測誤差・背景経験の設計

## 位置づけ

本書は個体としてのAgentにおける予測処理を定める。予測はFeeling、Desire、Actionを直接
決めない。相手との経験に対する予想とずれを、Agentが必要な時だけ判断材料にする補助信号
である。

## 原則

- D-11：既存Agent LoopにG1/G2の予測誤差と必要時のG3調査を加える。
- D-12：MainAgentは既存Agent Coreであり、予測・評価はその外側で行う。
- D-13：G1/G2はdirectな社会的入力への応答commit後に次発話を予測し、同subjectの次のdirect入力で一ターン遅れに評価する。
- D-14：予測、観測、観測後の解釈を時点で区別する。
- D-15：G1/G2は一回の追加LLM callで予測、評価、G3要否だけを返し、Memory候補、subject、Record IDは返さない。
- D-16：予測は少数候補と離散的期待度で表し、校正済み確率にしない。
- D-17：評価は候補との一致、意外性、解釈、不確実性を区別し、Feelingではない。
- D-18：G1/G2はMemory更新を決めない。通常EventとG3結果の経験はExperience Integration、ReflectionのMemoryはMemoryUpdateHandlerが扱う。
- D-19：G1/G2は理由付きでG3の必要性を判断し、Runtimeが低優先度Taskを作る。
- D-20：G3はMainAgentとは別のDeep Agentであり、共通Retrieval Toolを使う。
- D-21：G3は根拠に基づくfindingと未確定hypothesisを返し、Memoryを直接確定しない。
- D-22：G3結果は通常Agent Loopへ渡し、MainAgentが発話、探索、何もしないを判断する。
- D-23：G3は応答後に遅延実行し、direct入力を待たせない。
- D-24：背景経験は会話Memoryと別Storeに置く。
- D-25：背景経験はAgent自身のAIとしての過去であり、現在の相手との共有経験ではない。
- D-26：背景経験は起動時YAML投入でのみ置換する。
- D-27：背景経験と会話Memoryは共通Retrievalで検索する。
- D-28：背景経験を現在の相手の属性・共有経験へ転用しない。
- D-29：予測誤差はFeeling、Desire、Actionの材料になり得るが、迎合、信念更新、発話を強制しない。
- D-30：Common GroundはMemoryの`common-ground` kindで表す。
- D-31：Prediction、評価、G3 Taskと結果は監査可能に保存する。
- D-32：predictionContextはAgentとsubjectに所有され、Context budget内に収める。
- D-33：G1/G2失敗は通常応答を巻き戻さず、G3は期限・試行上限まで再試行する。
- D-34：予測誤差が後続判断へ使われたかを評価し、的中率は診断に留める。
- D-35：予測結果はDebug UIで観測できるが通常ユーザーへは開示しない。
- D-36：会話Memoryの書込みはMemoryWriteServiceだけを通す。
- D-37：Memoryと背景経験の検索はvector、keyword、subject、recencyを共通順位付けにする。
- D-38：Experience IntegrationとReflectionは必要時にRAGでMemory候補を取得する。
- D-39：MemoryWriteServiceがcreate、update、split、no-opを決める。
- D-40：memory-updateはLLMを呼ばず、決定済み更新だけを適用する。
- D-41：Reflectionとmemory-updateはMemoryWriteServiceとRAGを共有する。
- D-42：direct入力、memory-update、G3、reflectionの順に協調し、direct入力を待たせない。
- D-43：predictionContextには同subjectの前回Prediction、前回Action、評価、G3要約、Memory候補だけを置く。
- D-44：通常応答とG3再判断後のMemoryはExperience Integration、Reflection Memoryはmemory-updateが確定する。
- D-45：Reflection対象は独立に再試行できる。
- D-46：Feelingを確定するのはMainAgentだけである。
- D-47：MemoryIntentのtargetはMemory kindだけで、G3はMemoryIntentを出力しない。
- D-48：MemoryWriteServiceはAgent単位の直列化、version、冪等性を保証する。
- D-49：ReflectionはMemory後にRelationship、Concern、Selfを更新する。
- D-50：memory-updateは専用Handlerで処理する。
- D-51：G1/G2追加callはdeadlineとcall予算を持つ。
- D-52：構造化出力はdescription付きJSON Schemaを使い、Runtimeが検証する。

## フロー

```text
direct message(subject S)
  → Context Builder: Sの前回Prediction / 前回Action / 評価を取得
  → Desire Selector: Desire
  → MainAgent: Feeling / Action
  → commit
  → G1/G2: 前回Predictionを今回観測と照合し、次発話を予測
  → 必要時 G3 Task
  → G3 finding / hypothesis
  → prediction-g3-result の通常Agent Loop
  → Experience Integration
```

subjectを解決できないEventはPrediction Contextを読まず、他subjectのPredictionを混ぜない。
G1/G2の入力は今回のdirect発話、同subjectの前回Prediction、そのPredictionを作ったsource
RunのAction、限定された関連Memoryである。今回のMainAgent Actionは前回Predictionのeffect
評価対象ではない。

## G1/G2

出力は各G1/G2で最大1件の`predictions`、層ごとの`predictionEvaluations`、任意の
`investigation.reason`だけを持つ。評価は`match`、`surprise`、`interpretation`へ縮小し、
`investigation`がある時だけG3を起動する。
G1/G2はFeeling、Meaning、Memory候補、観測候補、subject ID、根拠Record IDを出力しない。
評価はMainAgentへの補助信号であり、Feeling、発話、保存を義務付けない。

## G3

G3は予測誤差又は解釈の不確実性を深掘りする。必要なMemory、背景経験、Self、Concernは
Toolで取得する。findingは取得済み根拠に基づく情報、hypothesisは未確定の解釈である。
Runtimeは結果を`prediction-g3-result` Eventとして通常Agent Loopへ渡す。MainAgentは現在の
Observation、Self、Memory、Concern、Relationshipに照らして使うかを決め、発話、保存、
Feelingを義務付けない。Experience Integrationだけが確定Eventから長期Memory候補を形成する。

## 検証

- 同subjectのPredictionだけがG1/G2とDesire SelectorのContextへ入る。
- G1/G2がFeelingやMemory候補を出力しない。
- G3が通常Loopを通り、発話しない成功を許す。
- findingとhypothesisを事実と未確定解釈として区別する。
- deadline、call予算、retryが通常会話を妨げない。
