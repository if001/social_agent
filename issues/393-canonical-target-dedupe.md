---
created_at: 2026-12-21
status: done
type: fix
plan: []
requirements: [FR-9, FR-129]
requires: agent
---

# 393 Agent CoreとProcessStateの感情重複判定をcanonical target IDで行う

起点: [再レビュー](../docs/work/reviews/2026-12-20-emotion-motivation-implementation-review-2.md) M3

## Background

Agent Core appraisalとProcessState appraisalの重複防止はtargetKind/targetLabel/causeLabelの文字列で行う。保存済みEpisodeの統合や`addAppraisal`はtargetIdを優先するため、同じcanonical targetに別名labelを付けると両方が加算され得る。

## Dependencies

なし。

## Scope

- Agent Core appraisalとProcessState appraisalの重複判定をcanonical target ID優先にする。
- targetIdがない場合だけlabel比較へfallbackする。
- 既存Episode統合と同じ対象同一性を使う。
- 同じ対象・感情・原因の別名labelテストを追加する。

## Out of scope

- 感情ごとの対象解決規則の変更。
- 保存Episodeの移行。

## Implementation notes

- 対象IDはRuntime resolver結果とself/eventの暗黙IDを同じ規則で解決する。
- targetIdが異なる同じlabelは重複として扱わない。

## Acceptance criteria

- [x] AC-1: canonical targetIdが同じappraisalは別名labelでも重複しない。
- [x] AC-2: canonical targetIdが異なるappraisalは同じlabelでも統合されない。
- [x] AC-3: IDを持たない対象はlabel fallbackする。
- [x] AC-4: unit testが追加され、既存の加算規則が維持される。

## Tests

- FR-9: 同じcanonical targetへの別名appraisalが二重加算されない。
- FR-129: 既存EpisodeのtargetId統合と重複判定が一致する。

## 実装メモ

- レビューで指摘された実装・テスト・資料を修正し、再レビューで残る正しさの問題がないことを確認した。
- レビュー記録: [2026-12-21-issue-393](../docs/work/reviews/2026-12-21-issue-393.md)
