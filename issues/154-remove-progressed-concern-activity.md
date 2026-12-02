---
created_at: 2026-12-02
status: done
type: change
plan: []
requirements: [FR-25, FR-95, FR-123]
requires: human
---

# 154 progressed Concern Activity を全廃する

元計画：なし（2026-12-02 の Concern review 整理）

## Background

`progressed` は以前の focusConcern 経路が記録していた進展マーカーである。
focusConcern 削除後は新しい `progressed` を作らないが、既存 DB 行と
review signals / Debug UI / Reflection の参照が残っている。

progress を review の判断に使わない方針のため、概念ごと削除する。

## 置換方針

既存 `progressed` は `deactivated` に置換しない。

- `deactivated` は Concern を閉じたことを意味する
- `progressed` は閉じていない
- 置換すると監査上、閉じていない Concern が閉じたように見える

したがって既存 `progressed` 行は削除する。
履歴として残す必要がある場合は、別の監査テーブルを新設せず、
この migration の dry-run 結果に件数を残す。

## Dependencies

- #153

## Scope

- `progressed` を `ConcernActivityKindSchema` から削除
- `ConcernReviewSignals` から削除
  - `lastProgressAt`
  - `progressCount`
  - `focusCountSinceProgress`
- `loadSignals` の progress 集計を削除
- review prompt から progress 記述を削除
- Reflection の lastMeaningful から progressed を削除
- Runtime persistence の空 `progressedConcerns` を削除
- Debug UI の progressed 表示・集計を削除
- 既存 `progressed` Activity を削除する data migration script
  - dry-run 既定
  - `--apply` で削除
  - 冪等
- 関連 test / fixture を更新

## Out of scope

- `deactivated` / `reviewed` / `focused` の意味変更
- 新しい progress 概念の追加
- Concern status の変更

## Implementation notes

- `scripts/remove-progressed-concern-activities.ts`
- `pnpm run concern:remove-progressed`
- `drizzle/` に手書き SQL を置かない
- 本番適用は人が行う
- 既存 `progressed` 行の削除後、review は observation / experience /
  currentDesire / createdMemories / signals（progress以外）で判断する

## 実装メモ（完了）

- `progressed` を型・signals・prompt・Reflection・Runtime・Debug UI から削除した。
- 既存行は `deactivated` ではなく削除する。
- 本番適用は `pnpm run concern:remove-progressed -- --apply` を人が実行する。
- レビュー: `docs/work/reviews/2026-12-02-issue-154.md`。

## Acceptance criteria

- [x] AC-154-1: `progressed` がコード上の Concern Activity 種別から消える。
- [x] AC-154-2: review signals から progress 項目が消える。
- [x] AC-154-3: review prompt から progress 記述が消える。
- [x] AC-154-4: Reflection / Runtime / Debug UI に progressed 参照がない。
- [x] AC-154-5: 既存 progressed を削除する冪等 script がある。
- [x] AC-154-6: 本番削除は人が実行する。
- [x] AC-154-7: test / tsc / lint が通る。

## Tests

- FR-25: progressed を含む fixture が schema で拒否される。
- FR-95: review signals に progress がない。
- FR-123: review prompt に progress がない。
- FR-25: script の dry-run / apply / 再実行。
