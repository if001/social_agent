---
created_at: 2026-12-20
status: done
type: feature
plan: []
requirements: [FR-9, FR-43]
requires: agent
---

# 371 expressionPolicyに複数感情・対象・社会性による抑制を反映する

起点: [動機・感情・社会性・substrateのモデル](../docs/work/notes/2026-12-19-motivation-emotion-sociality-model.md)

## Background

設計では、感情と社会性はDesireの形成とActionの選択へ影響し、Actionの表れ方にも直接作用する。社会性はActionを拒否・抑制でき、抑制が成功する場合と失敗する場合がある。現在の`desireExpressionPolicy`はactive / residualの中で最も強い1件だけからtoneを決め、現在のEventの対象、複数感情、Relationship、抑制の失敗を見ていない。

## Dependencies

- [369](369-emotion-episode-update-and-agent-core-input.md)
- [370](370-attention-candidate-motive-integration.md)

## Scope

- `desireExpressionPolicy`へ現在のEventの対象と、Self / Relationshipの制約を渡す。
- 複数のEmotionEpisodeを扱い、最も強い1件だけでなく、対象の一致と残響を考慮する。
- 社会性による抑制が成功する場合と失敗する場合を、expressionPolicyまたは監査記録で表現する。
- Agent Coreのpromptと`skills/response`の表れ方指示を更新する。
- 既存のtone / intensity / guidanceの契約を保ちつつ、複数感情と対象一致のtestを追加する。

## Out of scope

- 感情からConcernへの経路。
- EmotionEpisodeの減衰率の変更。
- AttentionCandidateの生成。

## Implementation notes

- 新しい`F_X`モジュールは作らず、`DesireSelector`のexpressionPolicyとAgent Coreの本文・応答を使う。
- 抑制はActionと表れ方へ適用し、EmotionEpisodeの強度を自動的に下げない。
- 抑制が成功しても残響が漏れる場合を表現できるようにする。
- 感情の強さだけでなく、対象が現在のEventと一致するか、Relationshipの境界を越えるかを扱う。
- ユーザーの価値やRelationshipの制約を感情で無効化しない。

## Acceptance criteria

- [x] AC-1: 複数のactive / residual EpisodeからexpressionPolicyを作れる。
- [x] AC-2: 現在のEventの対象と一致しない感情を、直接の行動指示として扱わない。
- [x] AC-3: 社会性の抑制が成功した場合と失敗した場合を区別できる。
- [x] AC-4: 抑制が成功しても残響が表れ方へ漏れる場合を表現できる。
- [x] AC-5: prompt、skill、testが新しい表れ方の契約と一致する。

## Tests

- FR-9: 複数感情と対象一致を反映したexpressionPolicy。
- FR-9: 社会性の抑制成功・失敗と残響の漏れ。
- FR-43: Desire SelectorとAgent Coreの表れ方がexpressionPolicyと矛盾しない。

## 実装メモ

- `desireExpressionPolicy`へ、現在のEventの対象ID・対象label、Selfのboundary、Relationshipのboundaryを渡す`DesireExpressionContext`を追加した。
- 対象IDがあるEpisodeはIDだけで照合し、targetIdがない場合だけlabelを使う。Event IDとEvent要約は対象に使わない。
- 対象が一致しない感情は、toneを残しても直接行動の指示を作らない。
- 抑制の成功・失敗は、境界があり、対象の感情が調整対象である場合にguidanceで示す。直接表現のintentionはexpress / challenge / protectとする。
- 抑制が成功しても残響が語調へ漏れる場合と、抑制がActionに及ばない場合を区別する。
- Agent Core promptと`skills/response`で、guidanceをtoneの一般的な説明より優先することを明記した。
- レビュー記録: [2026-12-20-issue-371](../docs/work/reviews/2026-12-20-issue-371.md)
