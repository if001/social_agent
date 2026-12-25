---
created_at: 2026-12-25
status: done
type: change
plan: []
requirements: [NFR-12, AC-27]
requires: agent
---

# 430 Debug UIの情報設計を実装する

## Background

Issue 429で、Debug UIを「結論→理由→証拠」の順に読み、各層の「入力→判断→出力」を追える設計へ改訂した。現行実装は旧い4段階のパネル構成とフラットなTimelineのままで、設計との差分が残っている。

## Dependencies

- [429](429-debug-ui-usability-design.md)（設計）
- D1のConversation Goalモデル整理（Issue 428）は対象外

## Scope

- Event詳細の上部に結論ヘッダーと判断サマリを追加し、5ステップを入力・判断・出力で表示する
- Step1を判断なしとし、kind / targetKindを生成元の入力として扱う
- 応答前PredictionをStep3、応答後PredictionをStep5、Scheduled TaskをStep4のTool結果、Memory mutationをStep5のExperience Integrationへ配置する
- Desire SelectorのexpressionPolicy、Agent Core入力、CommitのstateChangesを表示する
- Runtime専用分岐と、memory-update / reflection / person-reviewの非Agent Core経路を区別する
- Event Timelineにcompact / all、検索、期間、異常のみ、URL state、欠けていたConversation cellを実装する
- Stateに値の変化元Eventへの導線、Conversation Treeに検索・折りたたみ・スレッド概要を追加する
- Metricsに期間比較、定義・分母、対応するTimelineへの導線を追加する
- 要確認ビュー、Compareビュー、関連Eventパネルを追加する
- Tool実行とReflection/attemptの「詳細を表示」からraw Tool I/Oを除く
- 追加のread data（前期間集計、関連Event、State provenance、要確認集計）をrepository / read APIへ追加する
- 追加・変更した振る舞いをunit / contract / integration testで確認する

## Out of scope

- Agent Core、Desire Selector、Experience Integrationなどの判断内容の変更
- 新しい永続化テーブル、schema migration
- Peer Initiation Gateの新しい監査記録
- D1のConversation Goalモデル整理

## Implementation notes

- 主に`src/debug-ui/page.ts`、`src/debug-ui/repository.ts`、`src/debug-ui/server.ts`、`src/debug-ui/event-view.ts`を更新する。
- 既存の読み取り専用・HTML escape・Agent ownership filterを維持する。
- 旧パネル番号は廃止し、Step番号とパネル名を正とする。
- 設計書の未実装差分のうち、このIssueで実装しないものは設計書へ残す。

## Acceptance criteria

- [x] AC-430-1: Event詳細の先頭に結論・例外・判断サマリがあり、5ステップが入力・判断・出力で読める。
- [x] AC-430-2: 各層の判断境界が画面の値に対応し、Agent Coreが上流のPolicyを再評価しないことを文言と配置で示す。
- [x] AC-430-3: Prediction、Scheduled Task、Memory mutation、Commitの帰属が設計書と一致する。
- [x] AC-430-4: Timelineのcompact / all、検索、期間、異常のみ、Conversation列、URL stateが動く。
- [x] AC-430-5: State / Metricsから変化元Event・条件付きTimelineへ移動できる。
- [x] AC-430-6: 要確認、Compare、関連Eventが表示でき、データがない場合を明示できる。
- [x] AC-430-7: ToolとReflectionのraw Tool I/Oを詳細表示へ出さない。
- [x] AC-430-8: 追加・変更した振る舞いのテストがあり、`tsc --noEmit`、unit/contract、system、integrationが通る。
- [x] AC-430-9: spec-analyze changeでCRITICAL / HIGHがない。

## Tests

- `tests/unit/debug-ui.test.ts`にページ文言・ヘルパー・クエリ・ルートのテストを追加する
- 必要なread modelのintegration testを`tests/integration/debug-ui-repository.test.ts`へ追加する
- page scriptが構文的に有効であること、HTML escape、SELECT-only、Agent ownership filterを維持する
- 既存testの期待値を、新しい設計の表示へ正当に更新する

## 実装メモ

- Event詳細を結論ヘッダー、判断サマリ、5ステップの入力・判断・出力へ再構成した。
- Timelineにcompact / all、検索、期間、異常のみ、Runなし、URL state、Conversation列を実装した。
- 前期間Metrics、関連Event、State provenance、要確認APIをread modelと画面へ追加した。
- 要確認、Compare、関連Eventパネルを追加した。
- Agent CoreとDesire Selectorの判断境界、Predictionの応答前後の帰属、Step5 badge、memory mutation失敗を扱った。
- Tool実行・Reflection・Compareからraw Tool I/Oを除いた。
- レビュー記録: `docs/work/reviews/2026-12-25-issue-430.md`
- 分析記録: `docs/work/analyze/2026-12-25-430-change.md`
