---
created_at: 2026-12-22
status: doing
type: docs
plan: []
requirements: []
requires: agent
---

# 410 docs を AGENT.md と skill のディレクトリ構成へ整理する

## Background

`docs/` は現在、正の文書を直下に、設計メモを`docs/work/notes/`に、作業記録を`docs/work/`に置いている。`AGENT.md`とskillは`docs/D1/`、`docs/D2/`、`docs/work/`の各サブディレクトリを参照する構成を前提にしている。また、作業状態の`docs/work/planning/`がリポジトリ直下に残っている。

本Issueでは、文書の内容は変えずに、ディレクトリ配置と参照パスを`AGENT.md`とskillの構成へ合わせる。

## Dependencies

なし。

## Scope

- `docs/D2/REQUIREMENTS.md`、`docs/D2/ARCHITECTURE.md`、`docs/D2/TEST_STRATEGY.md`、`docs/D2/DEBUG_UI.md`を`docs/D2/`へ移動する。
- `docs/work/notes/AGENT_MOTIVATION_MODEL.md`、`docs/work/notes/AGENT_EVENT_AND_EXPERIENCE_OVERVIEW.md`を正の文書として`docs/D2/`へ移動する。
- `docs/work/notes/`の残りの設計メモと`docs/work/notes/`の記録を`docs/work/notes/`へ統合する。
- `docs/work/planning/`の作業状態を`docs/work/planning/`へ移動する。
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

検索した語：`docs/D2/REQUIREMENTS.md`、`docs/D2/ARCHITECTURE.md`、`docs/D2/TEST_STRATEGY.md`、`docs/D2/DEBUG_UI.md`、`docs/D2/AGENT_MOTIVATION_MODEL.md`、`docs/D2/AGENT_EVENT_AND_EXPERIENCE_OVERVIEW.md`、`docs/work/notes/`、`docs/work/notes/`、`docs/work/planning/`

| 場所 | 内容 | 対応 |
|---|---|---|
| `docs/` 直下の4文書 | 正の文書 | `docs/D2/`へ移動する |
| `docs/work/notes/AGENT_MOTIVATION_MODEL.md`、`docs/work/notes/AGENT_EVENT_AND_EXPERIENCE_OVERVIEW.md` | 正の文書 | `docs/D2/`へ移動する |
| `docs/work/notes/`の残り | 設計メモ | `docs/work/notes/`へ移動する |
| `docs/work/notes/` | 作業記録 | `docs/work/notes/`へ統合する |
| `docs/work/planning/` | grill-me-with-goalの作業状態 | `docs/work/planning/`へ移動する |
| `AGENT.md` | ディレクトリ構成と正の文書の参照 | 新構成へ更新する |
| `docs/`、`issues/`のパス参照 | 文書、Issue、レビュー記録 | 新構成へ更新する |
| `old_*`、`.agent-shell/transcripts/` | 旧文書、履歴 | 更新しない |

## 上流への反映

| 文書 | 反映内容 | 状態 |
|---|---|---|
| `spec/` | docsパスの参照のみ更新し、内容は変更しない | 反映済み |
| `docs/D1/`、`docs/D2/` | 文書配置と参照パスの変更であり、内容変更なし | 不要 |

## Implementation notes

- `docs/work/planning/`は`docs/work/planning/`へ名前を変えて移動する。
- `docs/work/notes/`と`docs/work/notes/`に同名ファイルがないことを確認してから統合する。
- `docs/D1/`と`docs/work/checklists/`は空ディレクトリを保持するため`.gitkeep`を置く。
- `docs/D2/`と`docs/work/notes/`の相対リンクは移動後の深さに合わせる。
- 正の文書の内容、Issueの記録内容は変更しない。

## Acceptance criteria

- [ ] AC-410-1: `docs/D2/REQUIREMENTS.md`、`docs/D2/ARCHITECTURE.md`、`docs/D2/TEST_STRATEGY.md`、`docs/D2/DEBUG_UI.md`が`docs/D2/`に存在する。
- [ ] AC-410-2: `AGENT_MOTIVATION_MODEL.md`と`AGENT_EVENT_AND_EXPERIENCE_OVERVIEW.md`が`docs/D2/`に存在し、`docs/work/notes/`は存在しない。
- [ ] AC-410-3: `docs/work/notes/`に旧`docs/work/notes/`と旧`docs/work/notes/`の記録が統合され、`docs/work/notes/`は存在しない。
- [ ] AC-410-4: `docs/work/planning/`が`docs/work/planning/`へ移動し、リポジトリ直下に`docs/work/planning/`が存在しない。
- [ ] AC-410-5: `docs/D1/`と`docs/work/checklists/`が存在する。
- [ ] AC-410-6: `AGENT.md`と現在の`docs/`、`issues/`、`spec/`の参照パスが新構成と一致する。
- [ ] AC-410-7: 移動した文書内の相対リンクが解決できる。
- [ ] AC-410-8: `old_*`と`.agent-shell/transcripts/`は変更されていない。

## Tests

- ファイル配置と削除対象の有無を検証する。
- パス参照の残存をgrepで検証する。
- 移動したMarkdownの相対リンクを検証する。
- `python3 .agents/skills/spec-analyze/scripts/trace_check.py --root .`を実行する。
- 文書チェック（`doc_check.py`）を実行する。
