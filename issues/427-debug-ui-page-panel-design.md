---
created_at: 2026-12-25
status: doing
type: docs
plan: []
requirements: [NFR-12]
requires: agent
---

# 427 Debug UIのページとパネル表示仕様を整理する

## Background

`docs/D2/DEBUG_UI.md`は、Event詳細を4ステップとして説明し、Mood、commitments、4ページのナビゲーションを前提にしている。一方、現行Debug UIは、Event Timelineの処理フローを5段階で示し、StateにEmotionEpisodeを表示し、Metricsページを持つ。

また、Timeline、Event詳細、Conversations、State、Metricsの各画面について、パネルの表示項目がコードと文書で一致していない。

## Scope

- `docs/D2/DEBUG_UI.md`を現在の画面構成に合わせて整理する
- ユーザー承認を得て、`docs/D1/PROJECT_OVERVIEW.md`からDebug UIのGoal Composition表示要件を削除する
- 共通シェル、ルーティング、ヘッダー、更新、エラー表示を整理する
- Agent選択、Event Timeline、Event詳細、Conversations、State、Metricsの各ページについて、パネルごとの表示項目とデータ元を整理する
- 偶数/奇数やステップのない旧パネル番号ではなく、Stepとパネル名で表示仕様を整理する
- 状態の品質表示: statusの判定、speaker/processor、JST、coverageの桁数、raw JSONの詳細表示を整理する
- コードと文書の既知の不一致を「現行実装との差分」として明記する

## Out of scope

- Debug UIのコード修正
- APIの追加・変更
- DB queryや表示データの追加
- Debug UIのテスト変更

## Implementation notes

- 対象ファイルは`docs/D2/DEBUG_UI.md`と、承認済みの`docs/D1/PROJECT_OVERVIEW.md`のGoal Composition表示要件。
- D1の修正は2026-12-25のユーザー承認に基づき、Debug UIがGoal Compositionをmessage位置へ表示する一文の削除だけを行う。
- 現行コードは`src/debug-ui/page.ts`、`src/debug-ui/repository.ts`、`src/debug-ui/event-view.ts`、`src/debug-ui/conversation-view.ts`、`src/debug-ui/person-knowing-profile.ts`、`src/debug-ui/server.ts`。
- 現在の画面は5つの画面ルートとAgent選択からなる。
- 現行もの: 5段階フロー、EmotionEpisode表示、Metricsページ。
- 現行実装との差分は実装を変えずに文書へ記録する。

## Acceptance criteria

- [ ] AC-427-1: 全ページのルーティング、ヘッダー、ナビゲーション、更新、エラー表示が整理されている。
- [ ] AC-427-2: Event Timelineのフロー、フィルタ、一覧列、行操作が整理されている。
- [ ] AC-427-3: Event詳細の5ステップと各パネルの表示項目、データ元、詳細表示が整理されている。
- [ ] AC-427-4: Conversations、State、Metricsの各パネルの表示項目が整理されている。
- [ ] AC-427-5: 旧Mood・commitments・4段階フロー・4ページ構成の記述が残っていない。
- [ ] AC-427-6: コードと文書の不一致が「現行実装との差分」として記録されている。
- [ ] AC-427-7: コード・API・DBは変更していない。

## Tests

- 文書のみのため自動testは追加しない
- trace_checkと`git diff --check`で確認する
