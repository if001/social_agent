---
created_at: 2026-12-20
status: created
type: docs
plan: []
requirements: [FR-9, FR-90]
requires: agent
---

# 373 動機・感情モデルの旧経路とドキュメントを整理する

起点: [動機・感情・社会性・substrateのモデル](../docs/note/2026-12-19-motivation-emotion-sociality-model.md)

## Background

設計メモと現行実装の照合で、Conversation Goalの残存、重複入力、旧Reflection target名、substrateや自己変化の入力経路など、実装上の整理対象が見つかった。また、動機・感情・社会性・substrateの新しい整理を、既存の要件・設計文書へ反映する必要がある。

## Dependencies

- [369](369-emotion-episode-update-and-agent-core-input.md)
- [370](370-attention-candidate-motive-integration.md)
- [371](371-expression-policy-sociality-regulation.md)
- [372](372-emotion-target-identity-concern-relationship.md)

## Scope

- Conversation Goalの残存引数、Conversation objectのgoal / mode field、古いコメントを削除する。
- `ObservationGateInput`の`concerns`と`activeConcern`、Desire Selectorの`currentConcern`と`concern`候補の重複を整理する。
- `selfChange`と`substrate`の直接入力とTool取得の経路を統一する。
- `self-mood` Reflection targetとskill名を`self`へ改名する。必要なDB migrationとデータ移行を行う。
- 設計メモの決定に合わせて、要件・設計・prompt・skillの記述を更新する。
- 削除した旧経路を参照するテストと文書を更新する。

## Out of scope

- 新しい感情ラベルの追加。
- AttentionCandidateのscore式の決定。
- 既存の公開APIの後方互換。

## Implementation notes

- ConversationはGoalやmodeを持たない。既存のthread、counterpart、turn、burst、cooldown、statusは残す。
- `self-mood`の改名は、機能の削除ではなく名前の整理として扱う。DB checkと既存データの移行を伴う。
- 正の文書の更新は、設計メモの決定と一致させる。一次ドキュメント`spec/`の変更が必要な場合は承認を求める。
- 旧経路を削除した後、参照しているテストと監査表示を更新する。

## Acceptance criteria

- [ ] AC-1: Conversation Goalの残存引数、field、コメントが削除される。
- [ ] AC-2: `concerns`と`activeConcern`、`currentConcern`と`concern`候補の重複が解消される。
- [ ] AC-3: `selfChange`と`substrate`の入力経路が一つに統一される。
- [ ] AC-4: `self-mood`のtargetとskill名が`self`へ改名され、必要なDB移行が完了する。
- [ ] AC-5: 要件・設計・prompt・skillが設計メモと一致する。

## Tests

- FR-9: 旧Conversation Goalと感情入力の残存参照がない。
- FR-90: Agent Coreの入力経路と文書が一致する。
