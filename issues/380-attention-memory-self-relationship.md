---
created_at: 2026-12-20
status: created
type: change
plan: []
requirements: [FR-43, FR-90, FR-97]
requires: agent
---

# 380 AttentionCandidateへMemory・Self・Relationshipの候補を追加する

起点: [実装レビュー](../docs/work/reviews/2026-12-20-emotion-motivation-implementation-review.md)

## Background

設計の`F_attn`はMemory、履歴、Self、Relationshipを入力に含める。現在のAttentionCandidateはPersonKnowingProfileの不足、Concern、感情、報酬、Predictionだけから作られ、Memory・履歴はAttentionCandidateを経由せずDesireへ直接渡る。Selfの境界を守る候補やRelationship修復の候補もない。

## Dependencies

- [379](379-self-change-gt-and-agent-core-inputs.md)

## Scope

- Memory・履歴からAttentionCandidateになる具体的な候補種別を追加する。
- Selfの境界侵害・Relationshipの修復・緊張を候補化する。
- Memory由来の候補を、ID-freeの検索結果要約から作る。Memory全文を候補へ複写しない。
- Desire SelectorのAttentionCandidateの順位とMemory直passの関係を整理する。
- Promptとtestを更新する。

## Out of scope

- 新しい検索基盤の追加。
- Relationship更新ロジックの変更。
- Attention scoreの保存。

## Implementation notes

- 既存の検索結果とPersonKnowingProfileを使い、新しい保存tableは作らない。
- Memory候補がAttentionに入っても、Desire SelectorがMemoryから事実を確認する経路は残す。
- 候補は対象と理由を保持し、単一のscoreへ合算しない。

## Acceptance criteria

- [ ] AC-1: Memory・履歴由来の候補がAttentionCandidateに追加される。
- [ ] AC-2: Selfの境界とRelationshipの緊張・修復が候補になる。
- [ ] AC-3: Memory候補へIDや全文を複写しない。
- [ ] AC-4: Desire SelectorはMemoryの事実確認経路を失わない。
- [ ] AC-5: promptとtestが更新される。

## Tests

- FR-43: Memory・Self・Relationship由来の候補がDesire Selectorへ届く。
- FR-97: 既存のsocial gap候補と新しい候補が同じAttentionCandidate集合で比較される。
