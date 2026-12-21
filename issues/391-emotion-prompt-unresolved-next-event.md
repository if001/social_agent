---
created_at: 2026-12-21
status: done
type: fix
plan: []
requirements: [FR-9, FR-129]
requires: agent
---

# 391 未解消感情の維持と次Event反映をprompt契約へ書く

起点: [再レビュー](../docs/work/reviews/2026-12-20-emotion-motivation-implementation-review-2.md) H8

## Background

Runtimeは同じ感情・対象・原因の再appraisalを加算し、今回のAssessmentをAction後に反映する。一方Agent Core promptは「今回のEventで生じた感情だけを返す」とだけ述べており、未解消原因を維持するために再評価してよいこと、今回返す評価が現在のActionや表現に使われないことを示していない。modelが未解消原因を推測したり、今回の出力感情を現在のActionの根拠にしたりする余地がある。

## Dependencies

なし。

## Scope

- Agent Core promptのEmotions節へ、未解消の原因・対象を今回Eventでも再評価してよいことを書く。
- 今回返すEmotion評価はAction決定後に保存され、次Event以降の状態として効くことを書く。
- 現在のActionは入力済みのactive/residual EmotionとEvent評価を根拠にすることを書く。
- response skillと設計メモの表現を揃える。

## Out of scope

- Assessment保存タイミングのRuntime変更。
- 感情の再評価アルゴリズム変更。

## Implementation notes

- prompt長の上限4,500文字を超えないよう、既存の重複表現を削る。
- 「現在のEventで生じた感情」を否定せず、未解消原因の再評価と区別する。
- Emotion Resolutionの契約と矛盾させない。

## Acceptance criteria

- [x] AC-1: promptに未解消原因の再評価可否が明記される。
- [x] AC-2: 今回の評価がAction後に反映され次Eventから効くことが明記される。
- [x] AC-3: 現在のActionの根拠となるEmotion入力が明記される。
- [x] AC-4: prompt長が上限以内で、response skillが矛盾しない。
- [x] AC-5: prompt契約のunit testが追加される。

## Tests

- FR-9: promptに未解消原因と次Event反映の契約がある。
- FR-129: Action決定とAssessment保存の順序にpromptが一致する。

## 実装メモ

- レビューで指摘された実装・テスト・資料を修正し、再レビューで残る正しさの問題がないことを確認した。
- レビュー記録: [2026-12-21-issue-391](../docs/work/reviews/2026-12-21-issue-391.md)
