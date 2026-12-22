---
created_at: 2026-12-05
status: done
type: change
plan: []
requirements: [FR-117, FR-118, FR-119, FR-120, FR-124, FR-128, FR-129, FR-130]
requires: human
---

# 181 Culture 廃止と自己更新要件への変更

元計画：なし（`docs/work/notes/2026-12-05-ghost-emergence-design.md`）

## Background

Culture を独立した runtime context 層として持つ設計を廃止する。
ゴースト固有のテーマ・ritual・sharedMemory・cultureStance は、
自己・Memory・Relationship・Concern と重複し、話題と自己定義を固定する。

ユーザーは 2026-12-05 に Culture 廃止方針を承認した。

## Dependencies

- なし

## 差分

| 種別 | ID | 内容 | 文書 |
|---|---|---|---|
| REMOVED | FR-117 | 家族共通 Culture を固定入力として `ConcernLifecycle.create` へ渡す | docs/D2/REQUIREMENTS.md |
| REMOVED | FR-118 | Culture stances の Memory seed / `cultureStance` migration | docs/D2/REQUIREMENTS.md |
| REMOVED | FR-119 | Culture テーマを Goal / Gate / Peer Initiation / create へ含める | docs/D2/REQUIREMENTS.md |
| REMOVED | FR-120 | Culture テーマの開かれた問い扱い | docs/D2/REQUIREMENTS.md |
| REMOVED | FR-124 | `cultureStance` を Self に保存する | docs/D2/REQUIREMENTS.md |
| REMOVED | AC-30 | `cultureStance` migration / preserve / create 入力の Integration test | docs/D2/REQUIREMENTS.md |
| ADDED | FR-128 | ゴースト定義を system prompt に置き、問いを列挙しない | docs/D2/REQUIREMENTS.md |
| ADDED | FR-129 | `state_changes` から SelfChange を生成し、Reflection / Agent Core / Concern で使う | docs/D2/REQUIREMENTS.md |
| ADDED | FR-130 | AgentSubstrate を自己記述として Context に含める | docs/D2/REQUIREMENTS.md |
| MODIFIED | C-10 | Culture の Memory seed / cultureStance の記述を削除 | spec/personal-agent-concept-design-restructured-v2.md |
| MODIFIED | C-72 | 共有文化の節を廃止し、自己更新とゴーストの創発へ置換 | spec/personal-agent-concept-design-restructured-v2.md |
| MODIFIED | C-25 | cultureStance preserve の記述を削除 | spec/personal-agent-implementation-design-v2.md |

## 影響範囲

検索語：Culture、culture、文化、cultureStance、FR-117、FR-118、FR-119、FR-120、FR-124、C-72

| 場所 | 内容 | 対応 |
|---|---|---|
| docs/D2/REQUIREMENTS.md R10 | 共有文化の要件 | 自己更新とゴーストの創発へ置換 |
| docs/D2/REQUIREMENTS.md AC-30 | cultureStance test | 廃止し、AC-34〜36を追加 |
| docs/D2/TEST_STRATEGY.md | FR-124 行 | FR-128〜130へ置換 |
| docs/D2/AGENT_MOTIVATION_MODEL.md | 文化の固定入力 / 共有文化節 | 自己更新とゴーストへ置換 |
| spec/personal-agent-concept-design-restructured-v2.md C-10 / C-72 | Culture の Memory seed / 共有文化 | 廃止・置換 |
| spec/personal-agent-implementation-design-v2.md C-25 | cultureStance preserve | 削除 |
| issues/178〜180 | Culture 前提の停止理由 | 新要件を参照して再開可能にする |

## 上流への反映

| 文書 | 反映内容 | 状態 |
|---|---|---|
| spec/personal-agent-concept-design-restructured-v2.md C-10 / C-72 | Culture 廃止と自己更新への置換 | 反映済み（ユーザー承認 2026-12-05） |
| spec/personal-agent-implementation-design-v2.md C-25 | cultureStance preserve の削除 | 反映済み（ユーザー承認 2026-12-05） |

## Out of scope

- Culture 関連コードの削除
- SelfChange / substrate の実装
- Concern 作成ロジックの変更
- 既存データの移行

## 実装メモ（完了）

- ユーザー承認 2026-12-05 に基づき、REQUIREMENTS / TEST_STRATEGY / AGENT_MOTIVATION_MODEL / 一次仕様を更新した。
- 旧 FR-117〜120 / FR-124 / AC-30 を廃止し、FR-128〜130 / AC-34〜36 を追加した。
- レビュー: `docs/work/reviews/2026-12-05-issue-181.md`。

## Acceptance criteria

- [x] AC-181-1: 旧 Culture 要件が廃止されている。
- [x] AC-181-2: ゴースト定義・SelfChange・substrate の新要件がある。
- [x] AC-181-3: TEST_STRATEGY が新要件へ更新されている。
- [x] AC-181-4: 一次仕様の C-10 / C-72 / C-25 が更新されている。
- [x] AC-181-5: ユーザー承認が記録されている。

## Tests

- FR-128: system prompt にゴースト定義があり、問いを列挙しない。
- FR-129: state_changes から SelfChange を生成する。
- FR-130: substrate を Context に含める。
