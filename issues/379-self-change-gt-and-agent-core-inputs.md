---
created_at: 2026-12-20
status: done
type: change
plan: []
requirements: [FR-9, FR-43, FR-129, FR-130]
requires: agent
---

# 379 G_t、SelfChange、Relationship、substrateをDesireと評価へ接続する

起点: [実装レビュー](../docs/work/reviews/2026-12-20-emotion-motivation-implementation-review.md)

## Background

設計の`F_M`はSelfChangeとsubstrateの連続性の理解`G_t`を入力にし、メタ認知をDesireの材料にする。現在SelfChangeとsubstrateはAgent CoreのToolでしか参照できず、Desire SelectorとAttentionCandidateに入らない。またSelfChangeはRelationship変化とsubstrateを受け取らず、Agent CoreのpromptもRelationshipとConcernを直接入力にしない。

## Dependencies

- [378](378-prediction-reward-emotion-input.md)

## Scope

- `G_t`をDesire SelectorとAttentionCandidateの入力へ渡す経路を追加する。
- Relationship更新をSelfChangeのstateChangesへ記録し、SelfChange Reflectorへsubstrateを渡す。
- Agent Coreの`F_E` / `F_A` / `F_X`に必要なRelationshipとConcernを、直接入力またはTool取得として明示する。
- 第三者を含むRelationshipをAgent Coreが評価・発言へ使える範囲を決めて実装する。
- 設計メモ、prompt、testを更新する。

## Out of scope

- すべてのRelationshipをAgent Core promptへ常時投入すること。
- 新しいMetaSelfやRelation保存table。
- 感情からConcernへの入力。

## Implementation notes

- `G_t`はID-freeの短いviewとして渡し、Agent CoreのTool取得経路と矛盾させない。
- SelfChangeはRelationship変化を含むが、単一EventのRelationship更新が即座に自己像を書き換えない。
- Agent CoreのRelationship/Concern入力は、現在のEventに必要な対象に限定し、Tool取得を採るならそのことを設計に明記する。
- SelfChangeとsubstrateの連続性は、何を入力し、どの状態へ反映するかを段階に分ける。

## Acceptance criteria

- [x] AC-1: SelfChangeとsubstrateの連続性がDesire Selectorの入力へ届く。
- [x] AC-2: Relationship変化がSelfChangeの判断入力になる。
- [x] AC-3: SelfChange Reflectorがsubstrateを参照できる。
- [x] AC-4: Agent CoreのRelationship/Concern入力経路がpromptとToolで一貫している。
- [x] AC-5: testと設計メモが更新される。

## Tests

- FR-43: G_tがDesireの候補判断に使われる。
- FR-129: Relationship変化とsubstrateがSelfChangeの入力になる。
- FR-130: substrateがSelfChangeとAgent CoreのTool経路で参照できる。

## 実装メモ

- 最新SelfChangeとsubstrateの連続性・知識境界を`metacognition` viewにまとめ、Desire SelectorとAttentionCandidateへ渡した。Agent Core promptには入れず、Tool取得を維持した。
- AttentionCandidateに`metacognition` source/kindを追加した。
- Relationship Reflectorの更新をReflection inputの`stateChanges`へ`relationships`として記録し、SelfChangeの判断入力にした。
- SelfChange Reflectorの入力へsubstrateを追加し、Reflectionの読み取りToolに`substrate_get`を追加した。
- Agent CoreのRelationship/ConcernはTool取得とし、第三者の全件投入を前提にしないことをresponse skillと設計メモに明記した。
- レビュー記録: [2026-12-20-issue-379](../docs/work/reviews/2026-12-20-issue-379.md)
