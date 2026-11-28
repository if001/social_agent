# Agent単純化レビューの評価

実施日: 2026-11-27

対象: `docs/work/analyze/2026-11-27-agent-pattern-field-review.md`

## 結論

一般的な「instructions + tools + 小さな出力 + 検索可能なテキスト記憶」へ近付ける方針は採用する。ただし、本Agentの目的は汎用Assistantではなく、経験で個体化する一個体を表すことである。そのため、Self、短期FeelingからRuntimeが算出するMood、持続するConcern、Agent所有のRelationship、検索可能なMemoryは残す。

削る対象は概念そのものではなく、同じ意味を二重に持つfield、Event種別から機械的に決まるmodel出力、model-facing viewに混ざるRuntime監査値、保存されても意味を消費していないfieldとする。

## 採用する変更候補

| 優先 | 対象 | 判断 | 根拠 |
|---|---|---|---|
| 1 | `ConcernProposal.operation` / `transition` | 削除候補 | create と derive の許可経路は既にtargetKindごとにRuntimeが強制しており、`transition` は `fork` の一値だけである。モデルは `focus` と `motiveKinds` だけを返し、Runtimeが経路からoperationを補う形へできる。 |
| 1 | `ConcernProposal.explorationMode` | 削除候補 | 現在は監査・Debug表示以外の意思決定に使われない。探索の向きはskill内の行動助言として残し、永続・構造化出力から外せる。 |
| 1 | `ConcernProposal.derivationReason` | Runtime導出を検討 | 派生Activityの監査理由は必要だが、親Concern、selected signal Memory、子focusからRuntimeが作る監査文で足りるかを先に検証する。LLM出力からは外す候補。 |
| 1 | Agent Core model view | 分離を採用 | `AgentCoreInput` はRuntimeの完全契約であり、実際のpromptはすでにその一部だけを投影している。明示的な`AgentPrompt` viewを作り、run ID、transport、limits、availableTools、state、memory retrieval traceを型から分離する。 |
| 1 | Selfの上限と`dispositionTendency` | 修正を採用 | `identity` / `disposition` はwriter側上限がなく、Harnessが正規表現で一部を抽出する。writerを800文字程度へ制限し、完全な短いDispositionを渡す。意味の正規表現抽出を削除する。 |
| 2 | `Memory.retrievalPriority` | 削除候補 | 現在はconfidenceからほぼ機械的に設定され、検索順位への寄与も小さい。検索はrecency、subject、keyword、vector、salienceへ集約する。 |
| 2 | `Memory.sourceAgentId` | 削除候補 | 現行FR-89のAgent所有・subject分離方針と緊張し、書込み・retriever・監査に旧列が残る。用途を確認した上で移行対象にする。 |
| 2 | `Memory.purpose` | 削除候補 | 現行schemaでは`perspective=user → user-context`、`self → self-guidance`の一対一であり、独立情報を持たない。`perspective`は認識主体を残すため保持する。 |
| 2 | `previousAssessment` / `previousDesire` / `recentExperiences` | prompt上で統合 | 永続正本は変えず、model viewでは時系列の`recent`配列へ投影する。直近のFeeling、Desire、Action、outcomeを一つの小さな見通しとして読ませる。 |
| 3 | Skill群 | 4群への再編を検討 | system promptを最小に保つ方針は維持する。event別Skillを無条件に1枚へ統合せず、conversation / self-directed / scheduled / reflection の4群で重複指示だけを除く。 |
| 3 | Event payload | discriminated union化を検討 | 共通payloadにformation、due、G3、scheduledの局所fieldが混在している。Event kind / targetKindごとのpayloadを型で分け、model viewは共通の小形へ投影する。 |

## 採用しない、又は先送りする候補

| 対象 | 判断 | 理由 |
|---|---|---|
| Feelingを空配列許容へ変更 | 不採用 | Feeling field自体がoptionalであり、感情が動かないEventはfieldを省略できる。`min(1)`は指定した場合に空の曖昧な評価を防ぐために必要。 |
| Moodを上位1〜3感情だけへ圧縮 | 不採用 | `levels`はsparse recordであり、10値を常に保存していない。感情ごとの減衰残差を捨てると、後のFeeling合成と個体差を不自然に変える。 |
| 感情別half-life / gainを削除 | 不採用 | `AffectDynamics`はRuntimeで消費され、Agentごとの感情残留の差を表す。現在overrideが少なくても、コンセプトに直接対応する。 |
| `MotiveKind` と `DesireIntention` の統合 | 不採用 | Concernのmotiveは持続する理由（好奇心、関係、Commitment等）、Desireのintentionは今回の働きかけ（尋ねる、表現する、休む等）で時間軸と消費者が異なる。語彙の説明と選択肢数は見直せるが、同一fieldにはしない。 |
| `motiveKinds` を必ず単数化 | 不採用 | 好奇心と関係形成、Commitmentと表現など複数の持続理由は個体らしい。最大3件を直ちに削らず、実データで冗長性を確認する。 |
| Memory kindを2種へ削減 | 先送り | `episodic`、`semantic`、`common-ground`、`self-related`、`self-change`はReflectionの更新制約を分ける。2種化は認知的境界を曖昧にし、まず実利用・検索品質の評価が必要。 |
| `importance` を数値salienceへ完全置換 | 不採用 | 現在の`importance`は実質的に「なぜ残すか」の自然言語理由であり、Agentが検索結果を理解する材料になる。field名と書込み契約を`significance`等へ統一する余地はあるが、数値だけにはしない。 |
| `perspective` をsubjectから導出 | 不採用 | subjectは「誰についてか」、perspectiveは「誰の経験として保存するか」で異なる。peer発言をAgentがどう受け取ったかを保存する現行コンセプトに必要。 |
| Memoryの`status` / `relation`を追加 | 先送り | field数を減らす目的に対し、statusとrelationの追加は新たなライフサイクル・migration・検索条件を作る。既存の`memory_mutations`監査とevidenceを越える用途を先に定義する。 |
| `memory-update` Eventの廃止 | 不採用 | 非同期・冪等・direct入力優先・失敗分離を担う。単なるService呼出しへ戻すと、Event駆動の監査と再試行境界を失う。 |
| concern-dueをReflectionへ統合 | 不採用 | 新しい経験を契機に一つのConcernから派生を検討する短い処理と、複数経験を睡眠的に整理するReflectionは時間軸と責務が異なる。現行のbatch coalescingを改善対象とする。 |
| G3を単純Toolへ畳む | 先送り | G3は予測誤差から生じる非同期の仮説探索であり、通常Toolの即時取得とは異なる。#105〜#107で縮小した入出力が実際に利用されているかを先に測定する。 |
| Scheduled Taskのreason / destination / source参照を削除 | 不採用 | reasonは予約の認可・由来、destinationは配送、source参照は監査と冪等に使う。model-facing viewから隠すことと、永続化から削ることを混同しない。 |

## 設計原則

1. **canonical stateは少数でよいが、意味を失わない。** Self / Mood / Concern / Relationship / Memoryは残す。
2. **モデルに選ばせない。** Event経路、所有権、ID、operation、監査時刻、配送実装はRuntimeが決める。
3. **model viewと永続監査を分ける。** promptには小さい自然言語view、DBには必要な根拠・冪等性・監査を保持する。
4. **自然言語の意味づけはLLM、整合性はRuntime。** 正規表現による人格・意味の切出しを増やさない。
5. **削除は実消費者をゼロにしてから行う。** Debug表示だけのfieldでも、監査・運用上の意味があれば用途を明文化するか、別途削除を判断する。

## 推奨する実施順

1. Agent Core model viewとSelf上限の分離。
2. Concern proposalを`focus + motiveKinds`へ縮小し、Runtimeが経路・系譜監査を補う。
3. Memoryの`sourceAgentId`、`retrievalPriority`、`purpose`の実消費者とmigration影響を調査し、削除可否を決める。
4. prompt上のrecent統合とSkill重複削減。
5. Memory kind、G3、Reflection table、Tool統合は実データの利用頻度と品質を測定してから再設計する。

## 追加評価: Observation / RecentExperience / Event / Scheduled Task

### ObservationとEvent

`DomainEvent`は監査・因果・配送の正本、`Observation`はEventから作る判断用の見方、Agent promptはそのさらに小さいviewである。現在は`Observation`にactor/source ID、content、transport context、provenance、causation/correlationが同居するため、型上の境界を分ける。

- 永続Eventに残す: `id`、`agentId`、`kind`、`occurredAt`、typed payload、`causationId`、`correlationId`。
- model viewに残す: Event種別、自然言語summary、最大数件のfacts、必要時の相手表示、現在時刻。
- model viewから外す: 全ID、transport、provenance、source実装、因果ID、payloadの実装詳細。
- `payload: record`はtargetKindごとのdiscriminated unionへ段階的に置換する。これはfield削除ではなく、不要fieldの混入を型で防ぐ変更である。

### RecentExperience

現在の`RecentExperience`はEvent / Run / Agent ID、Observation、Toolの生input/result、Action、failure、effect、progressを一つに持つ。Runtimeの再試行・Debugには完全形が必要だが、Agentには不要である。

- 永続・Runtime形は維持する。
- model viewは`occurredAt`、短いobservation、最終Action又はfailure、effect、progressChangedだけに縮める。
- `eventId`、`runId`、`agentId`、Toolの生input/result、actor/source ID、scheduler候補はmodel viewから除く。Tool結果は既存の共通Tool Result rendererによる要点だけを使う。
- `previousAssessment`、`previousDesire`も同じ時系列viewへ並べる。永続正本を統合せず、prompt生成だけを統合する。

### Scheduled Task

Scheduled Taskは心理状態ではなく、実行・再試行・配送のRuntime recordである。全fieldの削除ではなく、LLMが選ぶべきfieldを最小化する。

- Runtime / DBに残す: `id`、`agentId`、`executeAt`、`instruction`、`status`、`attempt`、作成・更新時刻、source / execution Event・Run参照。後者は冪等性・監査に必要である。
- Tool viewに残す: 後続操作用の参照、実行時刻、instruction、状態。
- LLM出力から削除候補: 自由文`reason`と自由文`destination`。人から明示された予約ならoriginはsource Eventから`user-request`としてRuntimeが導出できる。例外的なAgent自身の予約だけは`agent-time-exception`の小さい分類と、監査用の理由をRuntime側で保持する。
- 配送先は任意文字列ではなく、source Eventからのreply、owner user、channelのようなRuntime解決済みrouteへ縮小する。正確なroute enumと既存source Eventからの導出規則は詳細設計で決める。

### Self、Memory、Concern proposal

- `identity`は最大600文字、`disposition`は最大800文字、`commitments`は最大6件を推奨する。Harnessの正規表現による`dispositionTendency`を削除し、短い全本文を渡す。
- `Memory.importance`はcanonical Memoryから削除候補とする。Memory本文を「出来事・学んだこと・今後の意味が分かる短い検索可能テキスト」にし、更新理由は`memory_mutations.reason`だけへ残す。`retrievalPriority`と同時に削除し、検索はtext、embedding、subject、recencyを使う。
- `ConcernProposal.derivationReason`はLLM出力から削除する。Runtimeが親Concern、子focus、selected signal MemoryからActivity監査文を作り、evidence Memory IDを系譜根拠として保持する。

## トレーサビリティ

`trace_check.py --root .` は ERROR 0件、WARN 10件、INFO 27件。WARNは既存のFR-64、FR-70、FR-74、FR-75、FR-82、FR-85、FR-89、FR-93のテスト・由来不足であり、本レビューで追加した差分ではない。
