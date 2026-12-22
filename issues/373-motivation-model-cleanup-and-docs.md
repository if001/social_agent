---
created_at: 2026-12-20
status: done
type: change
plan: []
requirements: [FR-9, FR-90, FR-130]
requires: agent
---

# 373 動機・感情モデルの入力経路と重複入力を整理する

起点: [動機・感情・社会性・substrateのモデル](../docs/work/notes/2026-12-19-motivation-emotion-sociality-model.md)

## Background

設計メモと現行実装の照合で、Observation Gateの重複したConcern入力、Agent Coreへの自己変化・substrateの直接入力とTool取得の重複が見つかった。また、動機・感情・社会性・substrateの新しい整理を、設計メモとpromptへ反映する必要がある。

Conversation Goalの残存とReflection targetの旧名は、独立したIssueで扱う。

## Dependencies

- [369](369-emotion-episode-update-and-agent-core-input.md)
- [370](370-attention-candidate-motive-integration.md)
- [371](371-expression-policy-sociality-regulation.md)
- [372](372-emotion-target-identity-concern-relationship.md)

## Scope

- `ObservationGateInput`の`concerns`と`activeConcern`の重複を解消する。`activeConcern`と、そのためだけに取得しているevidenceを削除する。
- Desire Selectorの`currentConcern`と`concern` AttentionCandidateは、Issue 370で「完全なベクトル」と「順位情報」に役割を分けた状態を維持する。
- `selfChange`と`substrate`は、Agent Coreへの直接入力とTool取得の重複をなくし、Tool取得だけにする。
- `AgentCoreInput`、ContextBuilder、Context loader、bootstrapから不要になった直接入力を削除する。
- 設計メモとpromptの入力説明を、実装に合わせて更新する。
- `substrate`のAgent Core入力経路に合わせて、FR-130、AC-36、ARCHITECTURE、TEST_STRATEGYを更新する。
- 削除した入力を参照するtestを更新する。

## Out of scope

- Conversation Goalの残存引数とfield、文書の削除（Issue 374）。
- `self-mood` Reflection targetとskill名の改名、DB migration（Issue 375）。
- 新しい感情ラベルの追加。
- AttentionCandidateのscore式の決定。

## Implementation notes

- selfChangeとsubstrateは`self_change_search` / `substrate_get` Toolから取得する。Agent Coreのpromptへ直接入れない。
- Observation GateはConcernのfocus一覧だけを使い、activeConcernのobjectとevidenceを渡さない。
- 設計メモの入力説明を実装に合わせる。一次ドキュメント`spec/`の変更が必要な場合は承認を求める。
- 削除した入力への参照をtestと監査表示から除く。

## Acceptance criteria

- [x] AC-1: `ObservationGateInput`から`activeConcern`とそのevidenceが削除され、`concerns`だけになる。
- [x] AC-2: `currentConcern`と`concern`候補の役割分離が維持される。
- [x] AC-3: `selfChange`と`substrate`の直接入力がAgent CoreとContextBuilderから削除され、Tool取得だけになる。
- [x] AC-4: 削除した入力を参照するtestが更新され、Tool取得のtestが残る。
- [x] AC-5: 設計メモ、prompt、要件、設計文書の入力説明が実装と一致する。

## Tests

- FR-90: Agent Coreの入力経路と文書が一致する。
- FR-90: selfChangeとsubstrateの直接入力がなく、Toolで取得できる。
- FR-91: Observation Gate入力にactiveConcernの重複objectがない。

## 実装メモ

- `ObservationGateInput`から`activeConcern`と、そのためだけに取得していたevidenceを削除した。`concerns`はactive Concernのfocus一覧として維持した。
- `AgentCoreInput`から`selfChange`と`substrate`を削除し、ContextBuilderとContext loaderも直接入力を持たないようにした。Agent Coreは`self_change_search`と`substrate_get` Toolで取得する。
- `substrate`のAgent Core経路に合わせて、FR-130、AC-36、ARCHITECTURE、TEST_STRATEGY、設計メモを更新した。
- Conversation Goalの残存はIssue 374、`self-mood`の改名とDB移行はIssue 375へ分離した。
- レビュー記録: [2026-12-20-issue-373](../docs/work/reviews/2026-12-20-issue-373.md)
