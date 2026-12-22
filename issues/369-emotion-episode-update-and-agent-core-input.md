---
created_at: 2026-12-20
status: done
type: feature
plan: []
requirements: [FR-9, FR-90]
requires: agent
---

# 369 EmotionEpisodeの更新対象とAgent Core入力経路を設計に合わせる

起点: [動機・感情・社会性・substrateのモデル](../docs/work/notes/2026-12-19-motivation-emotion-sociality-model.md)

## Background

設計では、EmotionEpisodeはEventごとに全active / residualを減衰・解消し、Agent CoreやDesire Selectorへ渡すviewは件数を絞る。しかし現在はContext loaderが上位12件だけを読み込み、その同じ配列をRuntimeの更新にも使っている。13件目以降のEpisodeが減衰・解消されない。

またFR-90はAgent Core入力にProcessStateを含むことを求めている。現在の`AgentCorePromptView`には`processState`が含まれていない。predictionContextは[256](256-prediction-selector-input.md)の決定によりDesire Selectorの入力であり、Agent Coreのpromptへ戻さない。

## Dependencies

なし。

## Scope

- Runtimeが減衰・解消するEmotionEpisodeは、active / residualの全件を読み込む。
- Agent Core、Desire Selector、各Gateへ渡すEmotionEpisode viewは、最新の最大12件に絞る。
- Agent Coreのprompt viewへ`processState`を追加する。
- `AgentCoreInput`、Context loader、Context builder、Runtime更新、Desire Selector、promptの入出力を揃える。
- 13件以上のEpisodeとprocessStateの入力をテストする。
- predictionContextがDesire Selectorに残り、Agent Coreのpromptへ入らないことを維持する。

## Out of scope

- AttentionCandidateの候補拡張。
- expressionPolicyの複数感情対応。
- EmoEpisodeのcanonical target ID。
- Conversation Goal残存物の削除。

## Implementation notes

- 新しい`F_E`モジュールは作らず、既存の`EmotionRuntime`、`ProcessState`、Agent CoreのAssessmentを使う。
- `AgentCoreInput.emotionEpisodes`は更新対象の全件を持つ。prompt view、Desire Selector、Gateの各model入力でsliceする。
- `ContextBuilder`は更新対象を切り捨てない。既存の入力上限とmodel viewの上限を混同しない。
- predictionContextはDesire Selectorの入力であり、Agent Coreのprompt viewへ追加しない（Issue 256）。processStateはAgent Coreのprompt viewへ渡す。
- promptの`processState`説明と実際の入力を一致させる。使わないfieldを説明だけ残さない。

## Acceptance criteria

- [x] AC-1: active / residualのEpisodeが13件以上ある場合、全件がRuntimeの減衰・解消対象になる。
- [x] AC-2: Agent Core、Desire Selector、各Gateへ渡すEmotionEpisode viewは12件以下になる。
- [x] AC-3: Agent Coreのpromptに`processState`が含まれる。
- [x] AC-4: predictionContextはDesire Selectorへ渡り、Agent Coreのpromptへ入らない。
- [x] AC-5: 上記の入力経路を、既存のAgent Core / Runtime / Desire Selectorのテストで確認できる。

## Tests

- FR-9: 13件以上のEmotionEpisodeを更新し、全件が減衰する。
- FR-9: model viewは12件以下に制限される。
- FR-90: processStateがAgent Coreのpromptへ渡る。
- FR-62: predictionContextはDesire Selectorの入力に残り、Agent Coreのpromptへ入らない。

## 実装メモ

- `PostgresEmotionEpisodeRepository.listAll`を追加し、Context loaderはactive / residualの全Episodeを読む。
- `ContextBuilder`は更新対象の全Episodeを保持し、prompt budgetの計算だけ上位12件を使う。
- Agent Core prompt viewに`processState`を追加した。predictionContextはIssue 256の決定に従いDesire Selectorの入力に残し、Agent Core promptへは戻さない。
- 13件以上のRuntime減衰、Agent Core / Desire Selectorの12件view、Idle / Peer Gateの8件view、Observation Gate入力の5件viewをテストした。
- レビュー記録: [2026-12-20-issue-369](../docs/work/reviews/2026-12-20-issue-369.md)
