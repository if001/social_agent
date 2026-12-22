---
created_at: 2026-12-20
status: done
type: feature
plan: []
requirements: [FR-9, FR-43, FR-97]
requires: agent
---

# 370 AttentionCandidateへ感情・関係・報酬・予測の候補を統合する

起点: [動機・感情・社会性・substrateのモデル](../docs/work/notes/2026-12-19-motivation-emotion-sociality-model.md)

## Background

設計では、AttentionCandidateはConcern、EmotionEpisode、Self / Relationship、外部刺激・内部報酬、Predictionから作る。候補は発生源と対象を保持し、scoreは順位付けだけに使う。しかし現在のAttentionCandidateはname-gap、basic-gap、person-depth、memory-gap、concernの5種類だけで、GeneratorもEmotionEpisodeや報酬を参照しない。

またDesire Selectorは`currentConcern`と`attentionCandidates`内の`concern`候補の両方を受け取り、同じ関心を二重に扱う可能性がある。

## Dependencies

- [369](369-emotion-episode-update-and-agent-core-input.md)

## Scope

- AttentionCandidateに候補の発生源と対象を保持する。
- Concern、EmotionEpisode、Relationship、外部刺激・内部報酬、Predictionから候補を作る。
- 既存のname-gap、basic-gap、person-depth、memory-gap、concernを社会性・動機の候補として対応付ける。
- Desire Selectorの入力を整理し、scoreを候補の順位付けに限定する。
- `currentConcern`と`concern` AttentionCandidateの重複を解消する。
- promptとtestを更新する。

## Out of scope

- 新しい`M_t`モジュール、報酬table、MetaSelfの追加。
- 感情の対象ID解決。
- expressionPolicyの変更。

## Implementation notes

- 新しい`F_M` / `F_attn`モジュールは作らず、既存のAttentionCandidate生成、Context loader、Desire Selectorを使う。
- `R_t`はPrediction、ProcessState、Experience Integration、Concern Review、Tool結果から作る一時的なviewを使い、永続化しない。
- AttentionCandidateはsource、kind、対象、理由、scoreを保持する。対象をIDで解決できる場合だけIDを使い、labelは表示に使う。
- 候補を単一の全体的なscoreへ合算しない。scoreは候補間の順位付けにだけ使う。
- Concernは完全なベクトルとして`currentConcern`で扱い、AttentionCandidateの`concern`候補は順位情報として扱う。concern候補とcurrentConcernを二重に重み付けしない。

## Acceptance criteria

- [x] AC-1: Concern、EmotionEpisode、Relationship、報酬、PredictionからAttentionCandidateを作れる。
- [x] AC-2: AttentionCandidateが発生源と対象を保持する。
- [x] AC-3: Desire Selectorは候補のscoreを候補間の順位付けだけに使う。
- [x] AC-4: `currentConcern`と`concern`候補の二重weightを解消する。
- [x] AC-5: promptとtestで上記の入出力を確認できる。

## Tests

- FR-9: EmotionEpisodeから対象付きAttentionCandidateが作られる。
- FR-43: Desire Selectorが複数sourceの候補を区別し、単一scoreへ合算しない。
- FR-97: Concernとsocial gapの候補が同じAttentionCandidate集合で比較される。

## 実装メモ

- AttentionCandidateへ`source`、`targetKind`、`targetLabel`を追加した。sourceはconcern / emotion / sociality / reward / prediction。
- 感情候補はactiveなEmotionEpisodeだけから作る。residualは表れ方と語調に残し、Desireの対象候補にしない。
- ProcessStateと直近の実行結果から、進展・失敗の報酬信号を一時的に作り、AttentionCandidateへ渡す。新しい報酬保存は持たない。
- predictionContextから予測・G3の候補を作る。predictionContext自体はAgent Core promptへは戻さない。
- Desire Selectorにはconcern候補を含むAttentionCandidateを渡し、currentConcernは完全なベクトル、concern候補は順位情報として扱う。
- レビュー記録: [2026-12-20-issue-370](../docs/work/reviews/2026-12-20-issue-370.md)
