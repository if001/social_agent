---
created_at: 2026-12-22
status: done
type: docs
plan: []
requirements: []
requires: agent
---

# 411 D1の設計文書をD2へ移し、IDを新しい体系へ振り替える

## Background

D1には概念設計、実装設計、予測設計がある。D1の概念設計はPROJECT_OVERVIEWの位置づけだが、AGENT.mdとskillはD1に`PROJECT_OVERVIEW.md`を置く前提であり、実装設計と予測設計はD2の設計として扱う方針になった。

現在のC-IDは一次ドキュメント用で、D2へ移す設計文書の識別子にはならない。実装設計と予測設計のC-IDはD2の設計IDへ、概念設計のC-IDはOV-IDへ振り替える。

## Dependencies

なし。

## Scope

- `docs/D1/personal-agent-concept-design-restructured-v2.md`を`docs/D1/PROJECT_OVERVIEW.md`へ移動し、C-IDをOV-IDへ振り替える。
- `docs/D1/personal-agent-implementation-design-v2.md`を`docs/D2/design/system-implementation.md`へ移動し、C-IDをD-IDへ振り替える。
- `docs/D1/prediction-error-design.md`を`docs/D2/design/prediction.md`へ移動し、C-IDをD-IDへ振り替える。
- C-73をOV-21へ振り替える。C-73の記述内容はこのIssueでは変更しない。
- 現在の`docs/`、`issues/`、`tests/`、`src/`、`AGENT.md`のC-ID参照を新しいIDへ置き換える。
- `docs/D2/design/`と`docs/D2/detailed-design/`を追加する。詳細設計の中身は次のIssueで追加する。
- D2に`DOCUMENTATION_PLAN.md`を追加し、ディレクトリとIDの規則、旧IDとの対応を記録する。
- `AGENT.md`の文書構成、正の文書、根拠の参照を新しい構成へ更新する。

## Out of scope

- `docs/work/notes/`から設計メモをD2へ移す作業。次のIssueで行う。
- D1の設計文書の内容を要件と設計へ本格的に分類し直す作業。次のIssueで行う。
- 既存のFR / NFR / AC / ADR-IDの振り直し。
- `old_docs/`、`old_issues/`、`old_note/`、`old_spec/`の変更。
- `.agent-shell/transcripts/`の変更。
- `docs/work/notes/prediction_error.md`の参照と再利用。

## 差分

要件IDの追加、変更、削除はない。文書の配置とID体系を変更する。

## 影響範囲

検索した語：`C-NN`、`personal-agent-concept-design-restructured-v2.md`、`personal-agent-implementation-design-v2.md`、`prediction-error-design.md`、`spec/`

| 場所 | 内容 | 対応 |
|---|---|---|
| `docs/D1/personal-agent-concept-design-restructured-v2.md` | 概念設計 | `PROJECT_OVERVIEW.md`へ移動し、C-IDをOV-IDへ変更する |
| `docs/D1/personal-agent-implementation-design-v2.md` | 実装設計 | `docs/D2/design/system-implementation.md`へ移動し、C-IDをD-IDへ変更する |
| `docs/D1/prediction-error-design.md` | 予測設計 | `docs/D2/design/prediction.md`へ移動し、C-IDをD-IDへ変更する |
| `docs/`、`issues/`、`tests/`、`src/`、`AGENT.md` | C-ID参照 | 新しいIDへ変更する |
| `docs/D2/DOCUMENTATION_PLAN.md` | 文書とIDの規則 | 新規作成する |
| `docs/work/notes/prediction_error.md` | 古い予測設計メモ | 参照しない。内容は変更しない |

## 上流への反映

| 文書 | 反映内容 | 状態 |
|---|---|---|
| `docs/D1/PROJECT_OVERVIEW.md` | 概念設計を移し、OV-IDを付ける | 反映済み |
| `docs/D2/design/system-implementation.md` | 実装設計を移し、D-IDを付ける | 反映済み |
| `docs/D2/design/prediction.md` | 予測設計を移し、D-IDを付ける | 反映済み |

## Implementation notes

- 新しいID体系は`OV`（D1 Overview）、`D`（D2 Design）、`DD`（D2 Detailed Design）とする。C-IDはこの移行で廃止する。
- C-01〜C-19はOV-01〜OV-19、C-72はOV-20、C-73はOV-21へ変更する。
- C-20〜C-71はD-01〜D-52へ変更する。番号は元の順序を保つ。
- 既存のFR / NFR / AC / ADR-IDは変更しない。
- 移動元と移動先、旧IDと新IDの対応を`DOCUMENTATION_PLAN.md`へ記録する。
- `docs/work/notes/prediction_error.md`は古い記述であり、現行文書から参照しない。

## Acceptance criteria

- [x] AC-411-1: `docs/D1/PROJECT_OVERVIEW.md`が存在し、C-01〜C-19、C-72、C-73はOV-01〜OV-21になっている。
- [x] AC-411-2: `docs/D2/design/system-implementation.md`と`docs/D2/design/prediction.md`が存在し、C-20〜C-71はD-01〜D-52になっている。
- [x] AC-411-3: OV-21への振り替え後もC-73の旧記述が保持され、記述内容をこのIssueで変更していない。
- [x] AC-411-4: `docs/D2/design/`と`docs/D2/detailed-design/`と`docs/D2/DOCUMENTATION_PLAN.md`が存在する。
- [x] AC-411-5: 移行記録を除き、現在の`docs/`、`issues/`、`tests/`、`src/`、`AGENT.md`に旧C-IDと旧D1設計パスが残らない。
- [x] AC-411-6: 新しいOV-ID、D-ID、ID体系、移動元と移動先が`DOCUMENTATION_PLAN.md`に記録されている。
- [x] AC-411-7: `trace_check.py`で未定義のIDへの参照が増えない。
- [x] AC-411-8: `old_*`、`.agent-shell/transcripts/`、`docs/work/notes/prediction_error.md`は変更されていない。

## Tests

- IDの定義と参照をgrepで検証する。
- 移動前後のファイルの存在を検証する。
- `python3 .agents/skills/spec-analyze/scripts/trace_check.py --root .`を実行する。
- 既存のunit / contract / integration / system testを実行する。


## 実装メモ

- 移動とIDの対応は`docs/D2/DOCUMENTATION_PLAN.md`に記録した。
- C-73のConversation記述は移行時点のまま保持した。現在の要件との整合は後続Issueで扱う。
- ローカルのskill ID規則と`trace_check.py`をOV / D / DDと廃止C-IDに対応させた。
- 相対リンク: 欠損0件。
- `trace_check.py`: ERROR 3件（AC-147、AC-195、AC-407）、WARN 15件。すべて変更前から存在する。
- 型検査: 成功。
- 単体・契約テスト: 488件成功、1件失敗（`tests/unit/config-lifecycle.test.ts`のInitial Self値。変更前から存在する）。
- system test: 85件成功。
- integration test: 147件成功。
- `eslint .`: 既存の175件のエラー。このIssueの差分はテスト名の文字列変更だけである。
- レビュー: `docs/work/reviews/2026-12-22-issue-411.md`。
- 仕様の変更分析: `docs/work/analyze/2026-12-22-change.md`。
