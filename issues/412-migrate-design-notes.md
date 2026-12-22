---
created_at: 2026-12-22
status: done
type: docs
plan: []
requirements: []
requires: agent
---

# 412 設計メモをD2の設計・詳細設計へ移行し、要件と設計を分類する

## Background

Issue 411でD1の実装設計と予測設計をD2 designへ移し、C-IDをOV-IDとD-IDへ振り替えた。D2にはまだ設計領域の文書が少なく、`docs/work/notes/`には現在も設計に使うメモが残っている。

設計メモには、現在の設計として残す内容と、要件として扱う内容、検討の経緯や未決事項が混在する。ファイルを移すだけでは、D1/D2の設計文書と作業記録の境界が曖昧になる。

## Dependencies

- Issue 411（done）

## Scope

- 次の設計メモをD2の安定した領域へ移し、現在の設計文書として整理する。
  - `2026-12-11-layer-structure.md` → `docs/D2/design/agent-layers.md`（D-53）
  - `2026-12-12-conversation-concern-layers.md` → `docs/D2/design/conversation.md`（D-54）
  - `2026-12-13-person-knowledge-model.md` → `docs/D2/design/person-knowledge.md`（D-55）
  - `2026-12-19-emotion-concept.md` → `docs/D2/design/emotion-motivation/emotion.md`（D-56）
  - `2026-12-19-motivation-emotion-sociality-model.md` → `docs/D2/design/emotion-motivation/motivation.md`（D-57）
  - `2026-12-21-incompleteness-autonomy-emotion-cycle.md` → `docs/D2/design/emotion-motivation/autonomy-cycle.md`（D-58）
- 次の詳細設計メモをD2 detailed-designへ移す。
  - `2026-12-22-conversation-message-model-simplification.md` → `docs/D2/detailed-design/conversation-message-model.md`（DD-01）
  - `2026-12-14-knowing-stage-layers.md`と`2026-12-16-person-knowing-flow.md` → `docs/D2/detailed-design/person-knowing.md`（DD-02）
  - `agent-context-coordination.md` → `docs/D2/detailed-design/context-coordination.md`（DD-03）
- `2026-12-19-emotion-concept-implementation-review.md`を`docs/work/reviews/`へ移す。
- 各文書で、利用者やAgentから観測できる振る舞いを既存のFR / NFR / ACに対応づけ、内部の設計判断を設計本文に書く。要件の本文は新たに定義しない。
- 要件を参照する場合は、既存IDを該当文書の「要件との関係」に列挙する。
- 設計文書から日付、状態、メモであることを示す行を除き、要件との関係を明示する。旧設計の用語、旧schema、実装履歴と現在の要件・設計の整合は別Issueで扱う。
- 未決事項や検討の経緯は、設計文書に残す必要がある場合だけ「未決」として明示する。不要な経緯はIssueまたは作業記録へ分ける。
- 移行元のメモは削除する。Issueの履歴から参照する必要がある場合はIssue番号を書く。
- `docs/D2/DOCUMENTATION_PLAN.md`に新しい文書、ID、要件との関係を追記する。
- 現在の文書から旧メモのパスを新しいパスへ更新する。

## Out of scope

- D1の`PROJECT_OVERVIEW.md`にあるConversation記述と現在の要件の整合。別Issueで扱う。
- 移行した設計メモに残る旧用語、旧schema、実装履歴と現在の要件・設計の整合。別Issueで扱う。
- 新規のFR / NFR / AC IDの追加。既存要件で覆えない内容はIssue候補として報告する。
- 既存要件の本文の書き直し。
- 実装とテストの変更。
- `docs/work/notes/prediction_error.md`の参照と変更。
- Issue 411で追加したD-IDの変更。

## 差分

設計文書と詳細設計文書を追加し、作業メモを移す。要件IDは変更しない。

## 影響範囲

検索した語：移行対象の10メモ、`docs/work/notes/`、`D-53〜D-58`、`DD-01〜DD-03`

| 場所 | 内容 | 対応 |
|---|---|---|
| `docs/work/notes/`の移行対象メモ | 設計・詳細設計の検討記録 | D2 design / detailed-designへ移動し、内容を整理する |
| `docs/D2/design/` | 設計文書 | 6文書を追加する |
| `docs/D2/detailed-design/` | 詳細設計文書 | 3文書を追加する |
| `docs/work/reviews/2026-12-19-emotion-concept-implementation-review.md` | 実装レビュー | `docs/work/reviews/`へ移動する |
| `docs/D2/DOCUMENTATION_PLAN.md` | 文書の配置とID | 新しい文書・ID・要件対応を追記する |
| 現在の文書の旧メモ参照 | 参照パス | 新しい文書のパスへ更新する |

## 上流への反映

| 文書 | 反映内容 | 状態 |
|---|---|---|
| `docs/D1/PROJECT_OVERVIEW.md` | このIssueでは変更しない | 対象外 |
| `docs/D2/REQUIREMENTS.md` | 要件本文は変更せず、設計文書から既存要件IDを参照する | 不要 |

## Implementation notes

- 新しい文書のIDは、文書が表す設計判断に対して1つずつ付ける。文書内のすべての節にIDを付けない。
- 設計IDは`D-53`〜`D-58`、詳細設計IDは`DD-01`〜`DD-03`とする。
- 要件に当たる内容は既存の要件IDへ参照を張る。要件に当たる内容が既存要件にない場合は、文書に残さずIssue候補として報告する。
- 詳細設計は表、型、アルゴリズム、処理順序、移行手順を中心にする。
- 日本語の文書作成ルールに従い、体言止め、比喩、曖昧な表現を使わない。
- 文書の移動後、相対リンクとIDの参照を検査する。

## Acceptance criteria

- [x] AC-412-1: 10件の移行元メモが削除され、対応する9件のD2文書が存在する。
- [x] AC-412-2: 各文書にD-53〜D-58またはDD-01〜DD-03のいずれか1つの版だけが定義されている。
- [x] AC-412-3: 各文書に「要件との関係」があり、既存のFR / NFR / ACを参照している。
- [x] AC-412-4: 各文書は新しいFR / NFR / ACを定義せず、要件に当たる内容はREQUIREMENTSのIDで参照している。
- [x] AC-412-5: 現行から参照する旧メモパスが残っていない。
- [x] AC-412-6: `2026-12-19-emotion-concept-implementation-review.md`が`docs/work/reviews/`にある。
- [x] AC-412-7: `docs/work/notes/prediction_error.md`は変更されず、現行文書から参照されていない。
- [x] AC-412-8: 相対リンクに欠損がなく、`trace_check.py`のERRORがIssue 411時点から増えていない。

## Tests

- 相対リンクを検査する。
- 移行元と移行先のファイルの有無を確認する。
- `python3 .agents/skills/spec-analyze/scripts/trace_check.py --root .`を実行する。
- `2026-12-19-emotion-concept-implementation-review.md`の移動先を確認する。


## 実装メモ

- 設計メモ10件を9文書へ移し、D-53〜D-58とDD-01〜DD-03を付けた。
- 2026-12-14と2026-12-16のメモは`docs/D2/detailed-design/person-knowing.md`へ統合した。
- 各文書に要件との関係を追加した。REQUIREMENTSの本文とIDは変更していない。
- 移行元を参照する現在の文書のパスを新しい文書へ更新した。
- 相対リンクの欠損は0件。
- `trace_check.py`: ERROR 3件（AC-147、AC-195、AC-407）、WARN 15件。Issue 411時点と同じ件数で、変更前からある。
- 旧用語、旧schema、実装履歴と現在の要件の整合は後続Issueで扱う。
- 独立レビューはアカウント上限のため実行できず、自己確認の記録を`docs/work/reviews/2026-12-22-issue-412.md`に残した。
