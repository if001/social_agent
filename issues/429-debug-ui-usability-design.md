---
created_at: 2026-12-25
status: done
type: docs
plan: []
requirements: [NFR-12]
requires: agent
---

# 429 Debug UIを「結論から読む」情報設計へ見直す

## Background

Issue 427でDebug UIのページとパネル表示仕様を現行実装に合わせて整理した。一方、Event詳細は判断入力・判断結果・副作用が同じ重みで並び、処理フローはあるが、各層が何を入力し、何を判断し、何を出力したかを読み取るには複数パネルを突き合わせる必要がある。

また、Timelineは列が多く、フィルタ状態を共有できない。StateとMetricsは数値やraw dataが中心で、どのEventから変化したか、どの条件で絞り込んで確認するかへ移動しづらい。

## Scope

- `docs/D2/DEBUG_UI.md`を、結論→理由→証拠の順に読める情報設計へ更新する
- Event詳細の処理フローを、各層の「入力・判断・出力」が一続きで分かる形へ更新する
- Event詳細の先頭にEventの結論、失敗・例外、判断の要約を置く
- 入力・判断・出力の表示規則と、各層が判断すること・しないことを定義する
- Timelineの一覧密度、検索、フィルタ、異常のみ表示、URL stateを設計する
- 用語、空・未実行・記録なしの区別、関連対象への移動を設計する
- StateとMetricsを、変化元のEventや絞り込みTimelineへ移動できる入口にする
- 「要確認」と「比較」の調査ビューを設計する

## Out of scope

- Debug UIの実装
- API、DB、Runtime、Agent Coreの変更
- D1のConversation Goalモデルに関する未解決事項（Issue 428）

## Implementation notes

- 対象文書は`docs/D2/DEBUG_UI.md`のみ。
- Issue 427の現行画面の記述を土台に、採用した改善案を設計として追加する。
- 未実装の設計変更は「現行実装との差分」に残す。
- 実装時に既存APIで足りないデータは、設計上の要件として明記し、Issueを分ける。

## Acceptance criteria

- [x] AC-429-1: Event詳細の処理フローが、5段階それぞれの入力、判断、出力、次の層への受け渡しを明示している。
- [x] AC-429-2: 各層が判断することと、Agent Coreなどが再判断しないことを明示している。
- [x] AC-429-3: Event詳細の先頭が結論、失敗・例外、判断要約の順に読める設計になっている。
- [x] AC-429-4: 結論→理由→証拠の3層表示と、空・未実行・記録なしの区別が設計されている。
- [x] AC-429-5: Timelineの表示密度、検索、フィルタ、異常のみ表示、URL stateが設計されている。
- [x] AC-429-6: State、Metrics、要確認ビューからEventやTimelineへ移動できる設計になっている。
- [x] AC-429-7: 未実装の設計変更と現行実装の差分が記録されている。

## Tests

- 文書のみのため自動testは追加しない
- trace_checkと`git diff --check`で確認する
- spec-analyze changeを独立したサブエージェントで実行する

## 実装メモ

- [docs/D2/DEBUG_UI.md](../docs/D2/DEBUG_UI.md)を、結論→理由→証拠の順に読む目標設計へ更新した。
- Event詳細の5段階について、入力・判断・出力・次の層への受け渡しを明示した。
- Step1は判断なし、応答前予測はStep3、応答後予測はStep5、Scheduled TaskはStep4のTool結果、Memory mutationはExperience Integrationへ整理した。
- Eventの結論ヘッダー、判断サマリ、Step badge、未実行・対象外・記録なしの区別を追加した。
- Timelineのcompact表示、検索、期間、異常のみ、URL state、要確認ビュー、Compareビュー、関連Eventを設計した。
- 現行実装との差分と、追加で必要なread dataを§9へ記録した。
- レビュー記録: `docs/work/reviews/2026-12-25-issue-429.md`
- 分析記録: `docs/work/analyze/2026-12-25-429-change.md`
