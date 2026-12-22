---
created_at: 2026-12-22
status: done
type: docs
plan: []
requirements: []
requires: agent
---

# 410 docs を AGENT.md と skill のディレクトリ構成へ整理する

## Background

`docs/` は現在、正の文書を直下に、設計メモを`docs/note/`に、作業記録を`docs/work/`に置いている。`AGENT.md`とskillは`docs/D1/`、`docs/D2/`、`docs/work/`の各サブディレクトリを参照する構成を前提にしている。また、作業状態の`planining/`がリポジトリ直下に残っている。

本Issueでは、文書の内容は変えずに、ディレクトリ配置と参照パスを`AGENT.md`とskillの構成へ合わせる。

## Dependencies

なし。

## Scope

- `docs/REQUIREMENTS.md`、`docs/ARCHITECTURE.md`、`docs/TEST_STRATEGY.md`、`docs/DEBUG_UI.md`を`docs/D2/`へ移動する。
- `docs/note/AGENT_MOTIVATION_MODEL.md`、`docs/note/AGENT_EVENT_AND_EXPERIENCE_OVERVIEW.md`を正の文書として`docs/D2/`へ移動する。
- `docs/note/`の残りの設計メモと`docs/work/note/`の記録を`docs/work/notes/`へ統合する。
- `planining/`の作業状態を`docs/work/planning/`へ移動する。
- `docs/D1/`と`docs/work/checklists/`を作成する。内容は追加しない。
- `AGENT.md`と現在の`docs/`、`issues/`、`spec/`の参照パスを新構成へ更新する。
- 移動した文書内の相対リンクを新構成へ更新する。

## Out of scope

- `old_docs/`、`old_issues/`、`old_note/`、`old_spec/`の移動や参照更新。
- `.agent-shell/transcripts/`の履歴の参照更新。
- `PROJECT_OVERVIEW.md`、`GLOSSARY.md`、`UI_GUIDELINES.md`、`DOCUMENTATION_PLAN.md`、`IMPLEMENTATION_PLAN.md`の新規作成。
- 要件、設計、テスト方針の内容変更。
- Issueの本文やレビュー記録の内容変更。参照パスの更新だけを行い、記録内容は変更しない。

## 差分

要件IDの追加、変更、削除はない。正の文書の配置変更のみを行う。

## 影響範囲

検索した語：`docs/REQUIREMENTS.md`、`docs/ARCHITECTURE.md`、`docs/TEST_STRATEGY.md`、`docs/DEBUG_UI.md`、`docs/AGENT_MOTIVATION_MODEL.md`、`docs/AGENT_EVENT_AND_EXPERIENCE_OVERVIEW.md`、`docs/note/`、`docs/work/note/`、`planining/`

| 場所 | 内容 | 対応 |
|---|---|---|
| `docs/` 直下の4文書 | 正の文書 | `docs/D2/`へ移動する |
| `docs/note/AGENT_MOTIVATION_MODEL.md`、`docs/note/AGENT_EVENT_AND_EXPERIENCE_OVERVIEW.md` | 正の文書 | `docs/D2/`へ移動する |
| `docs/note/`の残り | 設計メモ | `docs/work/notes/`へ移動する |
| `docs/work/note/` | 作業記録 | `docs/work/notes/`へ統合する |
| `planining/` | grill-me-with-goalの作業状態 | `docs/work/planning/`へ移動する |
| `AGENT.md` | ディレクトリ構成と正の文書の参照 | 新構成へ更新する |
| `docs/`、`issues/`、`spec/`のパス参照 | 文書、Issue、レビュー記録、一次仕様 | 新構成へ更新する |
| `old_*`、`.agent-shell/transcripts/` | 旧文書、履歴 | 更新しない |

## 上流への反映

| 文書 | 反映内容 | 状態 |
|---|---|---|
| `spec/` | docsパスの参照のみ更新し、内容は変更しない | 反映済み |
| `docs/D1/`、`docs/D2/` | 文書配置と参照パスの変更であり、内容変更なし | 不要 |

## Implementation notes

- `planining/`は`docs/work/planning/`へ名前を変えて移動する。
- `docs/note/`と`docs/work/note/`に同名ファイルがないことを確認してから統合する。
- `docs/D1/`と`docs/work/checklists/`は空ディレクトリを保持するため`.gitkeep`を置く。
- `docs/D2/`と`docs/work/notes/`の相対リンクは移動後の深さに合わせる。
- 正の文書の内容、Issueの記録内容は変更しない。移行元のパスはIssue 410とレビュー記録に説明として残す。

## Acceptance criteria

- [x] AC-410-1: `docs/REQUIREMENTS.md`、`docs/ARCHITECTURE.md`、`docs/TEST_STRATEGY.md`、`docs/DEBUG_UI.md`が`docs/D2/`に存在し、`docs/`直下に存在しない。
- [x] AC-410-2: `AGENT_MOTIVATION_MODEL.md`と`AGENT_EVENT_AND_EXPERIENCE_OVERVIEW.md`が`docs/D2/`に存在し、`docs/note/`は存在しない。
- [x] AC-410-3: `docs/work/notes/`に旧`docs/note/`と旧`docs/work/note/`の記録が統合され、`docs/work/note/`は存在しない。
- [x] AC-410-4: `planining/`が`docs/work/planning/`へ移動し、リポジトリ直下に`planining/`が存在しない。
- [x] AC-410-5: `docs/D1/`と`docs/work/checklists/`が存在する。
- [x] AC-410-6: `AGENT.md`と現在の`docs/`、`issues/`、`spec/`の参照パスが新構成と一致する。
- [x] AC-410-7: 移動した文書内の相対リンクが解決できる。
- [x] AC-410-8: `old_*`と`.agent-shell/transcripts/`は変更されていない。

## Tests

- ファイル配置と削除対象の有無を検証する。
- パス参照の残存をgrepで検証する。
- 移動したMarkdownの相対リンクを検証する。
- `python3 .agents/skills/spec-analyze/scripts/trace_check.py --root .`を実行する。
- 文書チェック（`doc_check.py`）を実行する。

## 実装メモ

- 正の文書4件と`AGENT_MOTIVATION_MODEL.md` / `AGENT_EVENT_AND_EXPERIENCE_OVERVIEW.md`を`docs/D2/`へ移動した。
- `docs/note/`と`docs/work/note/`の記録を`docs/work/notes/`へ統合し、`planining/`を`docs/work/planning/`へ移動した。
- `docs/D1/`と`docs/work/checklists/`は`.gitkeep`を置いて保持した。文書は新規作成していない。
- `AGENT.md`、`docs/`、`issues/`、`spec/`の参照パスを新構成に更新した。一次仕様は参照パスのみ変更し、内容は変更していない。
- 移動した文書の相対リンクを更新し、`docs/`、`issues/`、`spec/`、`AGENT.md`のMarkdownリンク検査でmissing 0を確認した。
- `old_docs/`、`old_issues/`、`old_note/`、`old_spec/`と`.agent-shell/transcripts/`は変更していない。
- `trace_check.py`はCRITICAL / HIGHなし。既存のWARNは残る。`doc_check.py table-length`の33件は移動前からある表セル長の違反で、本Issueの経路変更では解消しない。
- レビュー記録: `docs/work/reviews/2026-12-22-issue-410.md`。
