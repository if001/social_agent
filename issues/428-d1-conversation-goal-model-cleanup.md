---
created_at: 2026-12-25
status: created
type: change
plan: []
requirements: [OV-06, FR-90, FR-92, FR-94]
requires: human
---

# 428 D1のConversation Goalモデルを現行のGoalなし仕様へ揃える

## Background

Issue 287とIssue 374でConversation Goal / mode / Goal Compositionを廃止した。`docs/D2/REQUIREMENTS.md`のAC-33と`docs/D2/DEBUG_UI.md`はGoalなしの設計へ更新済みで、実装にもGoal / modeはない。

一方、一次文書`docs/D1/PROJECT_OVERVIEW.md`には、軽量Goal ComposerがGoalとmodeのCompositionを作り、Eventへ記録するという現行形の記述が残る。Issue 427では、ユーザー承認を得てDebug UIがGoal Compositionを表示する一文だけを削除した。Goalモデル本体は承認範囲外なので未修正のままである。

## Dependencies

- [427](427-debug-ui-page-panel-design.md)
- Issue 287、374でConversation Goalを廃止済み

## Scope

- `docs/D1/PROJECT_OVERVIEW.md`のOV-06とConversation Goal / Goal Composer / Goal mode / Goal Compositionを現行仕様として説明する記述を削除または過去の決定の説明へ改める
- D1のConversation再接続手順から保存済みGoal / modeの再利用を除く
- 一次文書の変更なので、ユーザー承認後に実施する

## Out of scope

- D2、コード、DB、testの変更
- Conversation Goalの再導入
- Debug UIへのGoal表示の復活

## Acceptance criteria

- [ ] AC-428-1: D1にGoal Composer、Goal mode、Goal Compositionが現行仕様として残っていない。
- [ ] AC-428-2: D1のConversation再接続手順に保存済みGoal / modeの再利用が残っていない。
- [ ] AC-428-3: D1とD2 AC-33のConversation仕様が矛盾しない。

## Tests

- 文書のみのため自動testは追加しない
- `trace_check`、`git diff --check`、spec-analyze docsで確認する

## Approval

D1の修正内容と範囲を示したうえで、ユーザー承認を得てから着手する。`requires: human`。
