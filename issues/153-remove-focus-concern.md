---
created_at: 2026-12-02
status: done
type: change
plan: []
requirements: [FR-95, FR-94]
requires: agent
---

# 153 focusConcern を完全削除し ConcernLifecycle.review に統合する

元計画：なし（2026-12-02 の Concern 経路レビュー）

## Background

Experience Integration の `focusConcern` は、

- 今回の Event が現在の Concern を deactivate review に回す候補か
- progress か
- unchanged か

を別の LLM で判定している。

しかし実際に Concern を閉じるかは `ConcernLifecycle.deactivate` の review が決めており、
2段の LLM 判断が冗長になっている。

`focusConcern` の入力は Event / 経験 / 作成 Memory であり、
`ConcernLifecycle` の review 入力は継続日数・progress 回数・boredom などの signals で、
「閉じるか」の判断入力が分断されている。

## Dependencies

- なし

## Scope

### 削除

- `FocusConcernOutcomeSchema`
- `ExperienceIntegrationOutput.focusConcern`
- `ExperienceIntegrationInput.focusConcern`
- focusConcern 用 LLM call / schema / prompt / view
- Experience Integration repository の focusConcern 保存・progress 書き込み
- Runtime の focusConcern 束縛

### 統合

`ConcernLifecycle.deactivate` の review を唯一の close 判断にする。

- review input に次を追加
  - `observation`
  - `experience`
  - `currentDesire`
  - `createdMemories`
- review の decision は `keep | close` のみ
- `progress` は review では扱わない
- close の場合だけ既存どおり `create` する
- `concern-due` / `concern-formation` は Runtime の既存 lifecycle 経路を維持し、
  Experience Integration からの二重 review を避ける

### 呼び出し

Experience Integration の保存後、通常 Event では毎回
`ConcernLifecycle.deactivate` を1回呼ぶ。

- active Concern がなければ review しない
- `concern-due` / `concern-formation` は対象外
- review が close を返した場合だけ create

## Out of scope

- progress activity の全廃
- ConcernReviewSignals の削除
- concern-due / concern-formation の lifecycle 変更
- UI の大規模変更

## 実装メモ（完了）

- focusConcern の schema / prompt / LLM call / repository 保存を削除した。
- 通常 Event 後に ConcernLifecycle.deactivate review を1回呼ぶ。
- review は keep / close のみで、close 時だけ create する。
- concern-due / concern-formation の二重 review を避ける。
- レビュー: `docs/work/reviews/2026-12-02-issue-153.md`。

## Acceptance criteria

- [x] AC-153-1: focusConcern の schema / prompt / LLM call / repository 保存が削除される。
- [x] AC-153-2: Experience Integration が focusConcern を要求・保存しない。
- [x] AC-153-3: review input に Event / 経験 / Desire / Memory が入る。
- [x] AC-153-4: review の decision は keep / close のみ。
- [x] AC-153-5: close 時だけ create する。
- [x] AC-153-6: concern-due / concern-formation で二重 review しない。
- [x] AC-153-7: 関連 test / tsc / lint が通る。

## Tests

- FR-95: focusConcern が schema / output から消えている。
- FR-95: 通常 Event 後に review が1回呼ばれる。
- FR-95: active Concern がない場合は review しない。
- FR-95: close 時だけ create する。
- FR-95: concern-due では EI から review しない。
