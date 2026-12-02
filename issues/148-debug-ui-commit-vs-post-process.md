---
created_at: 2026-12-02
status: done
type: fix
plan: []
requirements: [NFR-12, FR-94]
requires: agent
---

# 148 Debug UI で同期 commit と commit 後の ConcernLifecycle / Experience Integration を分離する

元計画：なし（2026-12-02 の Debug UI レビュー）

## Background

現行の Event 詳細は、

- 4. Commit / State 変化
- 5. Core後処理

と分けているが、`concernActivities` をすべて Step4 に表示している。

実際の実行順は次の通り。

1. Agent Core の結果を Runtime が同期 commit する
   - Mood
   - 現在 Concern の focused activity
   - Conversation status / counter
   - Outbox の作成
2. commit 後に ConcernLifecycle が deactivate / create を実行する
   - `concern-due` / `concern-formation` の後処理
3. commit 後に Experience Integration が非同期で動く
   - progressed activity
   - Memory
   - Relationship
4. 配送・予測・G3・派生 Event などが続く

Experience Integration は deactivate / create を行わない。
deactivate / create は ConcernLifecycle の post-commit 処理である。

現行 UI では `progressed` や `deactivated` も Step4 に並ぶため、
同期 commit の変更と commit 後の処理が混ざっている。

## Dependencies

- #145
- #147

## Scope

### 4. Commit / State 変化

同期 commit の内容だけを表示する。

- Mood の差分
- focused Concern
- Conversation status / counter の変更
- Outbox 作成件数

`progressed`、`deactivated`、`created` は表示しない。

### 5. Core後処理

サブカードを次のように分ける。

- 5-1. ConcernLifecycle
  - deactivated
  - created
  - derived
  - reviewed
  - reason / previousCloseReason
- 5-2. Experience Integration
  - status / applied / failureReason
  - progressed Concern
  - Memory mutation
  - Relationship change
- 5-3. 配送
- 5-4. 派生 Event
- 5-5. 予測 / G3
- 5-6. Scheduled Task

### Event view

- `eventCommitView(detail)` を追加
- `eventPostProcessView(detail)` に ConcernLifecycle を追加
- `eventStateChangeView(detail)` は commit と post を混在させない

## Out of scope

- Runtime の実行順変更
- DB schema 変更
- Experience Integration の処理内容変更

## Implementation notes

- `focused` は同期 commit の Concern として Step4。
- `progressed` は Experience Integration の結果として Step5。
- `deactivated` / `created` / `derived` / `reviewed` は ConcernLifecycle として Step5。
- `stateChanges` のうち、mood は Step4、concerns / relationships / memory は Step5。
- `outbox` は作成件数を Step4、配送状態を Step5-3。
- 既存の #145 view test を更新する。

## 実装メモ（完了）

- Step4 を同期 commit（Mood / focused Concern / Outbox 作成）に限定した。
- Step5 に ConcernLifecycle と Experience Integration を分離した。
- deactivate / create は ConcernLifecycle が実行し、Experience Integration の `deactivate` outcome からも呼ばれる。
- progressed は Experience Integration、deactivated / created は ConcernLifecycle に表示する。
- レビュー: `docs/work/reviews/2026-12-02-issue-148.md`。

## Acceptance criteria

- [x] AC-148-1: Step4 に focused Concern と Mood だけが表示される。
- [x] AC-148-2: progressed が Step5 の Experience Integration に表示される。
- [x] AC-148-3: deactivated / created / derived / reviewed が Step5 の ConcernLifecycle に表示される。
- [x] AC-148-4: ConcernLifecycle と Experience Integration が別サブカードになる。
- [x] AC-148-5: Step4 に progress / deactivate / activate が混在しない。
- [x] AC-148-6: test / tsc / lint が通る。

## Tests

- NFR-12: focused が Step4、progressed が Step5 に分類される。
- NFR-12: deactivated / created が ConcernLifecycle に分類される。
- NFR-12: mood と relationship の state change が別ステップになる。
- NFR-12: outbox 作成と配送状態が別ステップになる。
