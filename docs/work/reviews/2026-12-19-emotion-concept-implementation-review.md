# 感情モデル実装レビュー（2026-12-19）

日付: 2026-12-19
対象: Issue 366、367、368
概念: [感情の概念整理](../../D2/design/emotion-motivation/emotion.md)
レビュー時点のmain: `11086f6c`

コードは変更していない。レビューでは、概念文書の要求とIssueの受入条件、実装、テストを照合した。

## 結論

EmotionEpisodeの保存・更新と、Agent Coreから次のEventへ感情を渡す基本ループは実装されている。一方で、概念の閉ループを全体として見ると、Attention、Concern、Relationshipとの接続と、時間・表れ方のモデルは未達または未定義である。

さらに、更新対象のEpisodeが上位12件に限定される問題がある。これは「EventごとにEpisodeが減衰する」という前提を壊すため、実装上の問題として優先して扱う必要がある。

## 判定

| 概念 | 判定 | 状況 |
|---|---|---|
| 対象・原因・発生源・強度を持つEpisode | 充足 | 18感情、7対象種別、4発生源、active / residual / endedを実装 |
| 複数感情の同時存在、原因ごとの分離 | 充足 | unit testで確認 |
| 対象解消後の残響 | 一部充足 | 解消時はresidualへ移り、Agent向けviewでは対象を消す |
| Eventごとの減衰・終了 | 一部充足 | 更新対象が上位12件に限定される |
| Agent Coreの感情評価・解消 | 充足 | `emotions` / `emotionResolutions`へ移行済み |
| Agent Coreから次のEventへの引き渡し | 充足 | system testで確認 |
| ProcessStateからの感情生成 | 一部充足 | boredom / angerは生成するが、二重生成をRuntimeで禁止していない |
| Desire Selectorへの反映 | 一部充足 | promptには渡るが、AttentionCandidateのscoreには使わない |
| Actionへの反映 | 一部充足 | DesireとexpressionPolicyを経由するが、行動差としての検証が弱い |
| Attentionへの反映 | 未達 | AttentionCandidate生成はEpisodeを参照しない |
| Concernとの接続 | 未達 | Concern作成・ReviewはEpisodeを参照しない |
| Relationshipとの接続 | 一部充足 | Relationshipは入力に使うが、感情の対象が人物モデルへcanonicalに接続されない |
| 複数感情の表れ方の合成 | 未達 | 最強の1件だけからtoneを決める |
| 感情の発生速度・維持・置換 | 未達または未決 | 半減期と残響率だけを実装 |
| 感情の調整・抑制 | 一部充足 | Agent Coreの指示に依存し、Runtimeに調整モデルがない |

## 実装できていること

- [emotion.ts](../../../src/domain/emotion.ts)に18感情、発生源、対象種別、状態、評価、解消、Episode、ID-free viewを定義した。
- [emotion-runtime.ts](../../../src/application/emotion-runtime.ts#L113)に、減衰、解消、残響への移行、同じ対象・感情・原因の統合、終了を実装した。
- Agent Coreの入力にactive / residual Episodeを渡し、出力を`emotions`と`emotionResolutions`へ置き換えた。
- [agent-runtime.ts](../../../src/application/agent-runtime.ts#L388)でAgent Coreの評価とProcessStateの評価を適用し、Event、Action、episodeの差分を同じtransactionで保存する。
- ProcessStateは、同じ意図の反復、受け身の会話、Tool実行量から対象付きのboredom / angerを作る。
- [desire-selector.ts](../../../src/application/desire-selector.ts#L44)でEpisodeから`expressionPolicy`を生成し、Agent Coreへ渡す。
- Observation Gate、idle会話Gate、peer開始GateはEpisodeを入力に使う。
- 次のEventで更新後のEpisodeが読み込まれることを[emotion-action-loop.test.ts](../../../tests/system/emotion-action-loop.test.ts)で確認している。

## 実装上の問題

### 1. 減衰・解消の対象が上位12件に限定される

[Context loader](../../../src/infrastructure/persistence/postgres-agent-context-loader.ts#L139)は、active / residual Episodeを12件だけ読み込む。

```ts
list(event.agentId, ["active", "residual"], 12)
```

その12件が`AgentCoreInput.emotionEpisodes`に入り、[Runtime](../../../src/application/agent-runtime.ts#L388)はこの配列をそのまま`applyEmotionEvent`へ渡す。

```ts
episodes: input.emotionEpisodes
```

このため、13件目以降のEpisodeは次のEventで減衰も解消もされない。DBには残ったままになり、強度が古い状態で保持され続ける。

Agent Coreへ渡すContextを12件に絞ること自体は設計としてあり得る。しかし、更新対象は全Episodeである必要がある。現在は、表示用の上位12件と更新対象の全Episodeが同じ配列になっている。

解消も、入力に含まれた12件にしか適用されない。

### 2. canonicalな対象参照が機能していない

[Issue 367](../../../issues/367-emotion-action-integration.md#L42)には、Runtimeが解決できる対象へcanonical参照を付けるとある。

しかし[addAppraisal](../../../src/application/emotion-runtime.ts#L95)で`targetId`が付くのは、次の場合だけである。

```ts
appraisal.targetKind === "self" ? { targetId: input.agentId } :
appraisal.targetKind === "event" ? { targetId: input.eventId } :
{}
```

`subject`、`concern`、`activity`、`future`、`situation`にはcanonical IDが付かない。

さらに、[解消の照合](../../../src/application/emotion-runtime.ts#L34)はtargetIdを使わず、`emotion`、`targetKind`、`targetLabel`、`causeLabel`の文字列一致で行う。`targetId`は保存されても、更新・解消の判断に使われない。

その結果、次の問題が起きる。

- 同じ相手でも表示名や呼び方が変われば、別Episodeとして扱われる。
- 同じConcernを対象にしても、Concernの永続IDへ結び付けられない。
- Concern終了時に、そのConcernを対象にしたEpisodeを自動的に解消できない。
- Relationshipの人物モデルと、その人物への感情が確実に接続されない。
- 解消の成否がモデルの自由記述ラベルに依存する。

対象付き感情を支える中心的な部分のため、優先度が高い。

### 3. 表れ方が最強の1件だけから決まり、対象を考慮しない

[desireExpressionPolicy](../../../src/application/desire-selector.ts#L44)は、active / residualの中から強度が最も高い1件だけを選び、その感情をtoneへ変換する。

```ts
const top = [...episodes]
  .filter(({ status }) => status === "active" || status === "residual")
  .sort((a, b) => b.intensity - a.intensity || ...)[0];
```

ここでは次を考慮していない。

- 現在のEventの相手・対象と、Episodeの対象が一致するか。
- activeな感情とresidualな残響を区別するか。
- 複数の感情が同時にある場合にどう合成するか。
- RelationshipやSelfの価値・境界による抑制。
- 抑制が成功したか失敗したか。
- 感情の対象ではない相手へ、どれだけ漏れるか。

例えば、アカへの怒りがactiveのまま、ユーザーへの応答を作る場合でも、最強のEpisodeがアカへの怒りなら、ユーザーへの返答のtoneがangryになる。

概念では、対象付き感情はその対象へ注意を向け、対象から外れた感情は残響として別の応答へ漏れると整理している。実装はこの区別を持たず、対象付きの怒りと対象を持たない残響を同じtone決定に使っている。

また、複数感情の優先順位と合成は概念の未決事項に残っているが、実装では「最強の1件」というルールを暗黙に決めている。このルールは概念にもIssueの受入条件にも書かれていない。

### 4. ProcessStateとAgent Coreの感情評価が二重に加算され得る

[Issue 367のAC-4](../../../issues/367-emotion-action-integration.md#L60)は、ProcessStateが対象付きboredomなどを作り、Agent Coreと二重に生成しないことを求めている。

実装では、Agent Coreの評価を追加した後、ProcessStateの評価を追加する。

```ts
for (const appraisal of input.appraisals ?? []) addAppraisal(next, ..., "agent", input);
for (const appraisal of input.processAppraisals ?? []) addAppraisal(next, ..., "process", input);
```

同じ対象・感情・原因のactive Episodeがあれば、`addAppraisal`は強度を加算して統合する。したがって、Agent CoreがProcessStateと同じboredom、同じ対象、同じ原因を返すと、Episodeは二重に作られないが、強度が二重に加算される。

現在の防止策は[Agent Coreのプロンプト](../../../src/infrastructure/agent/deep-agent-prompt.ts#L83)だけである。

> ProcessStateの反復や刺激の不足から作るboredomはRuntimeがEpisodeを作る。同じ原因をemotionsへ重複して返さない。

Runtime側で、ProcessStateの評価と同一のAgent Core評価を除外する処理はない。AC-4をRuntimeの保証として満たすには、プロンプトではなく`applyEmotionEvent`側の重複除外が必要である。

### 5. 時間モデルが半減期と残響率に限定される

概念では、発生速度、維持、解消、時間減衰、残響、置換を分けるとしている。実装しているのは、Eventごとの減衰と解消後の残響率だけである。

- 徐々に強くなる感情。
- 未解消の原因によって維持される感情。
- 期限や未来の接近で強まる感情。
- 怒りが安堵へ置き換わるような遷移。

これらは個別の再appraisalやProcessStateの反復を除き、モデル化されていない。概念の「未決事項」に残っているため、実装だけでなく設計の未解決事項として扱う必要がある。

## 既存の閉ループとの接続

### Concernループ

既存のConcernループは次のように動いている。

```text
active Concern
  → Desire Selector / Agent Core
  → Action
  → Experience Integration
  → Concern Review
  → close / create
  → 次のactive Concern
```

感情との接続状況は次の通りである。

- ConcernはDesire SelectorとAgent Coreの入力になる。
- Concernの作成・ReviewはEpisodeを参照しない。
- Concernのclose判断にboredomや怒りなどのEpisodeは使われない。
- Concernを対象にしたEpisodeはcanonicalなConcern IDを持たない。
- Concernがcloseされても、そのConcernを対象にしたEpisodeを解消する処理がない。

概念では、対象付き感情をAttentionCandidateとDesireの判断材料にし、Concernが終了した場合にそのConcernを対象にした感情を解消できるとしている。実装では、Concernから感情への入力はあるが、感情からConcernの判断・解消へ戻る経路はない。

### Relationship / person_modelループ

既存のRelationshipループは、主に次の経路である。

```text
Event / Memory
  → Reflection
  → other person_model
  → Desire Selector / Agent Core
  → Action
```

感情との接続状況は次の通りである。

- RelationshipはDesire SelectorとAgent Coreの入力になる。
- `subject`を対象にしたEpisodeにはcanonicalなsubject IDがない。
- Relationshipが変更されても、その相手を対象にしたEpisodeへ反映する処理はない。
- expressionPolicyはRelationshipを考慮しない。

残響をRelationshipやSelfへ直接書き込まないという禁止事項は守られている。一方で、Relationshipの変化と対象付き感情の変化を接続する仕組みはない。

### Attentionループ

既存のAttentionは次の経路である。

```text
PersonKnowingProfile / basic gaps / RelationshipStability
  → AttentionCandidate
  → Desire Selector
```

[buildContinuousDriveCandidates](../../../src/application/continuous-drive-attention.ts)はEpisodeを受け取らない。

Observation GateはEpisodeを見ている。ただし、これは外部投稿を通常Loopへ渡すかの前段フィルタであり、概念の内部的な注意の向きとは別物である。

したがって、概念の次の経路のうち、AttentionCandidateの部分は実装されていない。

```text
感情 → 注意の向き → Desire → Action
```

### Self / Memory / Reflection

- Selfを対象にしたEpisodeには`targetId=agentId`が付く。
- Selfの変化に伴ってEpisodeを更新する処理はない。
- ReflectionはEpisodeを更新しない。
- Experience IntegrationはAssessmentを受け取るが、Episodeを更新しない。
- MemoryはAgent Coreの入力になるが、MemoryからEpisodeを自動生成する処理はない。

この境界自体は、残響を直接RelationshipやSelfへ書き込まないという概念に反しない。ただし、MemoryやRelationshipの変化を感情の解消・再評価へどう戻すかは未実装である。

## コンセプト・設計上の漏れ

### 1. AttentionCandidateとEpisodeの対応規則がない

概念は感情から注意の向きを整理するが、次を定義していない。

- 対象付き感情が、どのAttentionCandidateのkindへ影響するか。
- 対象のラベルと候補のlabelをどう照合するか。
- 同じ対象への感情を候補scoreへどう反映するか。
- 感情の強度をどの程度scoreへ加えるか。
- 対象が合わない感情を無視するのか、残響として別候補へ流すのか。

そのため、Attentionを実装するには新しい設計が必要である。

### 2. Concern / RelationshipとEpisodeのID接続が未定義

概念はConcern終了時の感情解消に触れているが、次を定義していない。

- Episodeの`targetId`がどのテーブルのIDを指すか。
- Concernのfocusと`targetKind=concern`をどう照合するか。
- RelationshipのsubjectIdと`targetKind=subject`をどう照合するか。
- ConcernやRelationshipの変更時に、どのEpisodeを解消・残響化するか。
- 自動解消するのか、Agent Coreの明示的な解消に任せるのか。

現状の`targetId`はself / eventでしか設定されず、解消照合にも使われていない。

### 3. 複数感情の表れ方と抑制の規則がない

概念は、複数の感情が同時に存在し、抑制が成功する場合も失敗する場合もあるとするが、表れ方の合成規則がない。

- 強い感情を優先するのか。
- 感情の種類ごとに重みを変えるのか。
- activeとresidualをどう混ぜるのか。
- RelationshipやSelfの制約をどう反映するのか。
- 抑制の強さを何で表すのか。

実装は「最強の1件」という単純な規則を選んでいるが、これは概念の未決事項を実装側で暗黙に決めた状態である。

### 4. 発生・維持・置換の時間モデルが未定義

概念は発生速度、維持、解消、時間減衰、残響、置換を分けるとしているが、発生と維持と置換の形式化がない。

- 徐々に強くなる感情をどう表すか。
- 原因が残る間、どの程度維持するか。
- 置換は別の感情の追加と解消で表すのか、専用の遷移を作るのか。
- 未来の接近や期限をEvent時間へどう反映するか。

### 5. 対象種別の対応表が未定義

概念の対象には、人物、自分、他者の行動、出来事、活動、topic、未来、関係、規範、状況がある。

実装の`targetKind`は、`subject`、`self`、`concern`、`event`、`activity`、`future`、`situation`である。関係、規範、環境をどのtargetKindへ写すのかが定義されていない。topicや他者の行動を`activity`や`subject`へ写すのかも不明である。

### 6. 新規評価が同じEventのActionへ戻らないことを明文化していない

実装では、既存EpisodeからActionを決め、その後で今回の感情評価を適用する。

```text
既存Episode → Action決定
今回の感情評価 → Episode更新
```

今回生成された感情は、同じEventのActionには戻らず、次のEventから効く。

この1ターン遅れは、閉ループの安全性と理解のために重要である。しかし、概念には明示されていない。Issue 367のテストも、この遅延を暗黙に前提にしている。

### 7. 概念文書の未決事項と実装がずれている

[概念文書](../../D2/design/emotion-motivation/emotion.md#L714)には、感情ラベルの最終集合、警戒の扱い、発生速度、表れ方の合成などが「未決事項」として残っている。

一方で、Issue 366では18感情と`fear` / `anxiety`の分離が決まり、実装も完了している。文書の状態は「実装済み」だが、未決事項と実装済みの決定が混在している。

また、[Issue 367](../../../issues/367-emotion-action-integration.md#L16)のBackgroundには注意とあるが、Acceptance CriteriaにはAttentionへの反映がない。実装範囲と完了条件の対応が取れていない。

### 8. 対象を持たない状態の合成が未定義

概念は、緊張、苛立ちやすさ、低い気分などを、対象付き感情からこぼれる残響や複数感情の強さをまとめた状態として扱うとしている。

実装ではEpisodeごとのresidualはあるが、複数の残響をまとめた「低い気分」のような状態は持たない。expressionPolicyは最強の1件を選ぶだけで、残響の合成状態を持たない。

## テストの不足

現在のテストは、保存・更新エンジンと、Episodeが次の入力へ渡ることを中心に確認している。次の確認がない。

- 13件以上のEpisodeがある場合の減衰・解消。
- `subject` / `concern` / `activity`を対象にしたcanonical解決と解消。
- Concern終了時のEpisode解消。
- Relationship変更時のEpisodeとの整合。
- 感情EpisodeがAttentionCandidateのscoreへ与える影響。
- activeな対象付き感情とresidualの残響が、別の相手への応答へ与える影響の差。
- 複数感情がある場合のtone合成。
- RelationshipやSelfによる抑制。
- ProcessStateとAgent Coreの重複appraisalの抑止。
- 感情の有無・対象によって、DesireやActionが実際に変わること。

[emotion-runtime.test.ts](../../../tests/unit/emotion-runtime.test.ts)は、異なる対象・原因の同時保持、解消、減衰、終了を確認している。[emotion-action-loop.test.ts](../../../tests/system/emotion-action-loop.test.ts)は、あるActionで作られた感情が次のEventの入力へ渡ることを確認している。ただし、次のEventのAction選択が変わることまでは確認していない。

## 優先順位

1. 更新対象を全Episodeへ分離する。Context表示用の上位12件とは別に、更新エンジン用の全active / residualを読み込む。
2. targetIdと解消照合をcanonical IDへ対応させる。subject、concern、relationship、activityなどの対象を既存IDへ結び、解消・Concern終了・Relationship変更時の扱いを決める。
3. AttentionCandidateとEpisodeの対応を設計する。候補kindごとの対象照合とscoreへの影響を定義する。
4. Concern ReviewにEpisodeを入れるかどうかを決める。入れる場合は、active / 強度 / 対象一致 / 複数Event性を条件にし、一時的な感情だけでcloseしない。
5. expressionPolicyを対象対応・複数感情・抑制へ拡張する。現在の「最強1件」ルールを明文化し、対象の一致と残響の扱いを分ける。
6. 時間モデルとテストを追加する。発生速度、維持、置換、未来の接近をどこまで扱うかを先に決める。
7. 概念文書とIssueの完了条件を同期する。AttentionのBackground / AC不一致、実装済みと未決事項の混在を解消する。

## まとめ

- EmotionEpisodeの保存・減衰・解消・残響の基本実装、Agent Coreの感情評価、ProcessState、Desire Selectorへの入力、次のEventへの引き渡しは実装されている。
- 上位12件しか更新しない問題は、Eventごとに全Episodeが減衰するという前提を壊す実装上の問題である。
- Attention、Concern、Relationshipとの接続は、概念の中心経路であるにもかかわらず、まだ実装されていないか、ID接続が不十分である。
- 表れ方の合成、抑制、複数感情の優先順位、発生・維持・置換の時間モデルは、概念内でも未決のままである。実装は一部を最強1件とEvent減衰に単純化している。
- 現時点では、基本閉ループは実装済みであり、概念全体の完全充足は未達と評価する。
