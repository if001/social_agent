---
created_at: 2026-12-21
status: done
type: fix
plan: []
requirements: [FR-9, FR-129]
requires: agent
---

# 394 ProcessState所有感情とResidual viewの説明をpromptで一致させる

起点: [再レビュー](../docs/work/reviews/2026-12-20-emotion-motivation-implementation-review-2.md) M4, M5

## Background

promptはProcessStateがboredomを作るとは説明するが、受け身の会話へのanger（situation）やTool量が多い場合のboredomも所有することを説明していない。また感情Episodeの入力説明は常にtarget/causeを持つように読めるが、residualのEmotionEpisodeViewはtargetKind/targetLabel/causeLabelを持たない。

## Dependencies

なし。

## Scope

- Agent Core promptへProcessStateが生成する感情の種類と条件を簡潔に書く。
- residualがtarget/causeを持たないviewであることをpromptとskillで説明する。
- Desire Selectorとreflection-concern skillの入力説明を合わせる。

## Out of scope

- ProcessStateの感情生成条件の変更。
- Residualの保存形式変更。

## Implementation notes

- prompt長4,500文字以内を維持する。
- 「ProcessStateと同じ感情を重複して返さない」を守れるように条件を明示する。
- Residualをactiveと区別し、対象や原因を捏造しないよう書く。

## Acceptance criteria

- [x] AC-1: promptがboredomとanger（situation）のProcessState所有を説明する。
- [x] AC-2: residualがtargetKind/targetLabel/causeLabelを持たないことを入力説明に明記する。
- [x] AC-3: Agent Core、Desire Selector、reflection-concern skillが矛盾しない。
- [x] AC-4: prompt長が上限以内で、unit testが追加される。


## Tests

- FR-9: ProcessState所有感情をAgent Coreが重複生成しない説明がある。
- FR-129: residual viewの説明が実際のID-free viewと一致する。

## 実装メモ

- レビューで指摘された実装・テスト・資料を修正し、再レビューで残る正しさの問題がないことを確認した。
- レビュー記録: [2026-12-21-issue-394](../docs/work/reviews/2026-12-21-issue-394.md)
