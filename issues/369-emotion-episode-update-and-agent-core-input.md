---
created_at: 2026-12-20
status: created
type: feature
plan: []
requirements: [FR-9, FR-90, FR-96]
requires: agent
---

# 369 EmotionEpisodeの更新対象とAgent Core入力経路を設計に合わせる

起点: [動機・感情・社会性・substrateのモデル](../docs/note/2026-12-19-motivation-emotion-sociality-model.md)

## Background

設計では、EmotionEpisodeはEventごとに全active / residualを減衰・解消し、Agent CoreやDesire Selectorへ渡すviewは件数を絞る。しかし現在はContext loaderが上位12件だけを読み込み、その同じ配列をRuntimeの更新にも使っている。13件目以降のEpisodeが減衰・解消されない。

またFR-90はAgent Core入力にProcessStateを含むことを求め、FR-96はpredictionContextを補助信号として扱うことを求めている。現在の`AgentCorePromptView`には`processState`と`predictionContext`が含まれていない。

## Dependencies

なし。

## Scope

- Runtimeが減衰・解消するEmotionEpisodeは、active / residualの全件を読み込む。
- Agent Core、Desire Selector、各Gateへ渡すEmotionEpisode viewは、最新の最大12件に絞る。
- Agent Coreのprompt viewへ`processState`と、IDを含まないcompactな`predictionContext`を追加する。
- `AgentCoreInput`、Context loader、Context builder、Runtime更新、Desire Selector、promptの入出力を揃える。
- 13件以上のEpisode、processState、predictionContextの入力をテストする。

## Out of scope

- AttentionCandidateの候補拡張。
- expressionPolicyの複数感情対応。
- EmoEpisodeのcanonical target ID。
- Conversation Goal残存物の削除。

## Implementation notes

- 新しい`F_E`モジュールは作らず、既存の`EmotionRuntime`、`ProcessState`、Agent CoreのAssessmentを使う。
- `AgentCoreInput.emotionEpisodes`は更新対象の全件を持つ。prompt view、Desire Selector、Gateの各model入力でsliceする。
- `ContextBuilder`は更新対象を切り捨てない。既存の入力上限とmodel viewの上限を混同しない。
- `predictionContext`のviewは、`previousPrediction.output`、`previousAction`、`g3Summary`、`reconsideration`、`g3`など、判断に使う内容だけを残し、ID、agentId、runId、内部参照を含めない。
- promptの`processState`説明と実際の入力を一致させる。使わないfieldを説明だけ残さない。

## Acceptance criteria

- [ ] AC-1: active / residualのEpisodeが13件以上ある場合、全件がRuntimeの減衰・解消対象になる。
- [ ] AC-2: Agent Core、Desire Selector、各Gateへ渡すEmotionEpisode viewは12件以下になる。
- [ ] AC-3: Agent Coreのpromptに`processState`が含まれる。
- [ ] AC-4: Agent CoreのpromptにID-freeのcompactな`predictionContext`が含まれる。
- [ ] AC-5: 上記の入力経路を、既存のAgent Core / Runtime / Desire Selectorのテストで確認できる。

## Tests

- FR-9: 13件以上のEmotionEpisodeを更新し、全件が減衰する。
- FR-9: model viewは12件以下に制限される。
- FR-90: processStateがAgent Coreのpromptへ渡る。
- FR-96: predictionContextのcompact viewがAgent Coreのpromptへ渡り、IDを含まない。
