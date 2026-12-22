---
created_at: 2026-11-30
status: done
type: change
plan: []
requirements: [追加]
requires: human
---

# 127 Concern lifecycle を create / deactivate に統合する（文書変更）

元計画：なし（[設計メモ](../docs/work/notes/2026-11-30-concern-lifecycle-consolidation.md) 起点）

## Background

Concern の作成が `ConcernFormationModel`（concern-formation / Experience Integration / Reflection）と `concern_propose`（concern-due の derive）に散らばっている。`explorationMode` は schema に残るが apply で無視され、探索候補は FormationModel に渡らず、deactivate は「続きすぎ・変化なし・退屈」を明示的なシグナルとして扱っていない。

設計メモでは、作成を `ConcernLifecycle.create`、終了を `ConcernLifecycle.deactivate` に集約する。create は active 0 前提で、`selectPolicy`（LLM）→ `generateWithPolicy`（LLM）の2回で policy と focus を決める。concern-due は deactivate → create、concern-formation は active 0 の緊急 create に限定する。文化は family-level の直接入力とし、個体の stance は Self の `cultureStance` に保存する。

本 Issue は正の文書を更新する。実装は後続 Issue で行う。

## Dependencies

- #126（共有文化の土台。文化テーマと既存 stance を使う）

## 差分

| 種別 | ID | 内容 | 文書 |
|---|---|---|---|
| MODIFIED | C-72 | 共有文化は family-level の直接入力とし、個体の stance は Self の `cultureStance` に置く。Memory seed は検索用の経験として残せる | `spec/personal-agent-concept-design-restructured-v2.md` |
| MODIFIED | C-10 | 文化の初期 Memory と、Self に保存する文化 stance を区別する | `spec/personal-agent-concept-design-restructured-v2.md` |
| MODIFIED | C-25 | Reflection は文化の種と `cultureStance` を preserve する | `spec/personal-agent-implementation-design-v2.md` |
| ADDED | FR-121 | Concern の作成と終了を `ConcernLifecycle.create` / `deactivate` に集約する。create は active 0 前提、deactivate は LLM review で閉じ、active 0 を許容する | `docs/D2/REQUIREMENTS.md` |
| ADDED | FR-122 | `create` は `selectPolicy` と `generateWithPolicy` の2回の LLM で policy と focus を決める。policy は内部専用で、focus と食い違ってもエラーにしない | `docs/D2/REQUIREMENTS.md` |
| ADDED | FR-123 | `deactivate` の review は、継続期間・進展なし・退屈・反復・Commitment をシグナルとして受け取り、`stagnant` / `bored` / `stale` などで閉じられる | `docs/D2/REQUIREMENTS.md` |
| ADDED | FR-124 | family 文化の direct input と、Self の `cultureStance` を追加する。既存 agent は migration で backfill する | `docs/D2/REQUIREMENTS.md` |
| MODIFIED | FR-23 | Agent CoreはConcernを作成・選択せず、`ConcernLifecycle.create` / `deactivate`だけがlifecycle commitへ渡す | `docs/D2/REQUIREMENTS.md` |
| MODIFIED | FR-25 | lifecycle commitから`derive`を除き、次Concernを`create`で作る。active 0を許容する | `docs/D2/REQUIREMENTS.md` |
| MODIFIED | FR-24 | create / deactivate の lifecycle commit を明記する。active 0 は一時的に許容する | `docs/D2/REQUIREMENTS.md` |
| MODIFIED | FR-26 | idle は explorationMode を記録しない。deepen / bridge / distant は create の内部 policy とする | `docs/D2/REQUIREMENTS.md` |
| MODIFIED | FR-27 | bridge / distant の具体的対象への着地は create の policy 生成で行う | `docs/D2/REQUIREMENTS.md` |
| MODIFIED | FR-28 | 探索領域カタログは create の distant 候補として使う。concern-formation は active 0 の緊急 create に限定する | `docs/D2/REQUIREMENTS.md` |
| MODIFIED | FR-33 | `concern_due_focus`だけをconcern-due専用Toolとし、`concern_propose`を持たない | `docs/D2/REQUIREMENTS.md` |
| MODIFIED | FR-44 | ReflectionのReflectorは新規Concernを作らず、deactivate後の次Concernは`create`が作る | `docs/D2/REQUIREMENTS.md` |
| MODIFIED | FR-56 | MemoryIntentのtargetからConcernを外し、Concernは`ConcernLifecycle`で扱う | `docs/D2/REQUIREMENTS.md` |
| MODIFIED | FR-66 | concern-dueの発話条件をdeactivate → createの結果に合わせる | `docs/D2/REQUIREMENTS.md` |
| MODIFIED | FR-85 | Agent CoreはConcernをToolで提案せず、`create` / `deactivate`だけが扱う | `docs/D2/REQUIREMENTS.md` |
| MODIFIED | FR-67 | idleはConcernを作成・派生せず、終了後の次Concernは`deactivate` → `create`で作る | `docs/D2/REQUIREMENTS.md` |
| MODIFIED | FR-68 | `concern-formation`はactive 0の緊急createに限定し、active 1ではno-op | `docs/D2/REQUIREMENTS.md` |
| MODIFIED | FR-69 | `concern-due`は`deactivate` → `create`。`derive` / `concern_propose`を持たない | `docs/D2/REQUIREMENTS.md` |
| MODIFIED | FR-76 | concern-due は derive / concern_propose ではなく deactivate → create で次を作る。外部発話の条件は維持する | `docs/D2/REQUIREMENTS.md` |
| MODIFIED | FR-95 | FocusConcern の deactivate 条件に停滞・退屈・反復を加え、次の Concern は create で作る | `docs/D2/REQUIREMENTS.md` |
| MODIFIED | FR-117 | 文化ファイルは family-level の直接入力とし、個体 stance は Self に保存する | `docs/D2/REQUIREMENTS.md` |
| MODIFIED | FR-118 | 初期 Memory seed と `cultureStance` の migration を区別する。Concern は投入しない | `docs/D2/REQUIREMENTS.md` |
| MODIFIED | FR-119 | 文化テーマを create の入力にも含める | `docs/D2/REQUIREMENTS.md` |
| MODIFIED | AC-5 | `concern_propose`が存在せず、`concern_due_focus`だけがconcern-due専用であることを確認する | `docs/D2/REQUIREMENTS.md` |
| ADDED | AC-28 | create / deactivate の active 0・one-active・2回 policy を確認する | `docs/D2/REQUIREMENTS.md` |
| ADDED | AC-29 | deactivate review の停滞・退屈・反復シグナルを確認する | `docs/D2/REQUIREMENTS.md` |
| ADDED | AC-30 | cultureStance の Self 保存・migration・create 入力を確認する | `docs/D2/REQUIREMENTS.md` |
| MODIFIED | AC-17 | MemoryIntentのtargetからConcernを外し、Concern lifecycleへ渡すことを確認する | `docs/D2/REQUIREMENTS.md` |
| MODIFIED | AC-21 | concern-dueが`deactivate` → `create`又は無発話完了だけを行うことを確認する | `docs/D2/REQUIREMENTS.md` |
| MODIFIED | FR-120 | Reflection は文化 Memory と `cultureStance` を変更しない | `docs/D2/REQUIREMENTS.md` |

`concern_propose` / `derive` / `explorationMode` の削除は実装用語であり、要件 ID は FR-76 / FR-95 の変更で扱う。

## 影響範囲

検索した語：`ConcernFormationModel`、`concern-formation`、`concern-due`、`concern_propose`、`derive`、`explorationMode`、`deepen`、`bridge`、`distant`、`cultureStance`、`共有文化`

| 場所 | 内容 | 対応 |
|---|---|---|
| `spec/personal-agent-implementation-design-v2.md` §364, §567, §630, §748, §774, §782-790 | Concern 作成、concern_propose、concern-formation、concern-due、explorationMode の記述 | 更新する |
| `spec/personal-agent-concept-design-restructured-v2.md` C-10, C-72, §268 | 文化の Memory seed、Shared Culture、cultureStance | 更新する（承認待ち） |
| `spec/personal-agent-implementation-design-v2.md` C-25 | Reflection の preserve 対象に cultureStance を追加 | 更新する（承認待ち） |
| `docs/D2/REQUIREMENTS.md` FR-23, FR-24, FR-25, FR-26, FR-27, FR-28, FR-33, FR-44, FR-56, FR-66, FR-67, FR-68, FR-69, FR-76, FR-85, FR-95, FR-117, FR-118, FR-119, FR-120, AC-5, AC-17, AC-21, AC-28, AC-29, AC-30 | Concern lifecycle、探索、concern-due、文化、Tool公開 | 更新する |
| `docs/D2/ARCHITECTURE.md` §122, §152, §168, §201 | Concern lifecycle、create / deactivate、探索 | 更新する |
| `docs/D2/AGENT_EVENT_AND_EXPERIENCE_OVERVIEW.md` §56, §65, §106, §142 | concern-due、Concern 形成、create | 更新する |
| `docs/D2/TEST_STRATEGY.md` §148-149 | FR-95 / FR-44 の test 観点 | 更新する |
| `docs/D2/AGENT_MOTIVATION_MODEL.md` §45, §69, §105, §179, §303-305, §315-318 | Concern 形成、concern-due、探索 mode、文化 | 更新する |
| `skills/concern-formation/SKILL.md` | active 0 の緊急 create に限定 | 更新する（実装 Issue） |
| `skills/concern-due/SKILL.md` | deactivate → create。derive を削除 | 更新する（実装 Issue） |
| `skills/concern-lifecycle/SKILL.md` | `concern_propose` を削除。create / deactivate の判断へ | 更新する（実装 Issue） |
| `skills/idle/SKILL.md` | explorationMode の文章を削除。deepen / bridge / distant は create 内部 | 更新する（実装 Issue） |
| `src/application/concern-formation.ts` | ConcernFormationModel の入力 | 更新する（実装 Issue） |
| `src/application/concern-lifecycle.ts` | create / deactivate の lifecycle | 更新する（実装 Issue） |
| `src/application/concern-reevaluation.ts` | concern-due の再検討 | 更新する（実装 Issue） |
| `src/application/agent-runtime.ts` | concern-formation 分岐 | 更新する（実装 Issue） |
| `src/application/experience-integration.ts` | deactivate 後の次 Concern | 更新する（実装 Issue） |
| `src/infrastructure/persistence/postgres-reflection.ts` | Reflection の deactivate 後の次 Concern | 更新する（実装 Issue） |
| `src/infrastructure/persistence/postgres-experience-integration.ts` | deactivate → create の commit | 更新する（実装 Issue） |
| `src/infrastructure/tools/agent-context-tools.ts` | concern_propose Tool | 削除する（実装 Issue） |
| `src/domain/contracts.ts` | explorationMode / ConcernProposalSchema | 削除する（実装 Issue） |
| `src/application/scheduler.ts` | explorationCandidates の payload | 更新する（実装 Issue） |
| `config/culture/social-agents.yaml` | 文化テーマ / stance の正 | 更新しない（#126 の設定を維持） |
| `scripts/data/culture-stance-migration.json` | aka / shiro の migration 提案 | 実装 Issue で使う |
| `tests/unit/concern-formation-model.test.ts` | ConcernFormationModel | 更新する（実装 Issue） |
| `tests/unit/agent-state-patch.test.ts` | create / derive の適用 | 更新する（実装 Issue） |
| `tests/unit/experience-integration.test.ts` | deactivate 後の形成 | 更新する（実装 Issue） |
| `tests/unit/scheduler.test.ts` | concern-formation / concern-due | 更新する（実装 Issue） |
| `tests/integration/persistence.test.ts` | Concern lifecycle の永続化 | 更新する（実装 Issue） |

## 上流への反映

| 文書 | 反映内容 | 状態 |
|---|---|---|
| `spec/personal-agent-concept-design-restructured-v2.md` C-72 | 文化は family-level の直接入力、stance は Self | 承認待ち |
| `spec/personal-agent-concept-design-restructured-v2.md` C-10 | 文化 Memory と Self stance の区別 | 承認待ち |
| `spec/personal-agent-implementation-design-v2.md` C-25 | Reflection は文化 seed と stance を preserve | 承認待ち |
| `docs/D2/REQUIREMENTS.md` FR-121, FR-122, FR-123, FR-124 | create / deactivate、2回 policy、deactivate シグナル、cultureStance | 承認待ち |
| `docs/D2/REQUIREMENTS.md` FR-23, FR-24, FR-25, FR-26, FR-27, FR-28, FR-33, FR-44, FR-56, FR-66, FR-67, FR-68, FR-69, FR-76, FR-85, FR-95, FR-117, FR-118, FR-119, FR-120, AC-5, AC-17, AC-21, AC-28, AC-29, AC-30 | 既存要件の更新 | 承認待ち |
| `docs/D2/AGENT_MOTIVATION_MODEL.md` | Concern lifecycle と文化の記述 | 承認待ち |

## Scope

- 上記の正の文書を更新する。
- `spec/` の変更はユーザーの承認を得てから反映する。
- `docs/D2/REQUIREMENTS.md` の FR を追加・更新する。
- `docs/D2/AGENT_MOTIVATION_MODEL.md` の Concern / 文化の記述を更新する。
- 実装コードは変更しない。

## Out of scope

- `ConcernLifecycle` の実装。
- `cultureStance` の DB migration の実行。
- 既存コード・テストの変更。
- 文化テーマの追加・変更。

## Implementation notes

- 設計メモの「決定事項」を正とする。
- create は active 0 前提、親を閉じない。deactivate は LLM review で閉じる。
- concern-formation は active 0 の緊急 create、concern-due は deactivate → create。
- `deepen` / `bridge` / `distant` は create の内部 policy。公開 field にしない。
- `concern_propose` は削除し、Agent Core は Concern を作成しない。
- 文化は family-level の直接入力。個体 stance は Self の `cultureStance`。
- 人による承認が必要なため `requires: human`。承認前に `status: done` にしない。

## Acceptance criteria

- [x] AC-127-1: C-72 / C-10 / C-25 の差分が承認され、一次ドキュメントに反映される。
- [x] AC-127-2: REQUIREMENTS に FR-121, FR-122, FR-123, FR-124 が追加され、FR-23 / FR-24 / FR-25 / FR-26 / FR-27 / FR-28 / FR-33 / FR-44 / FR-56 / FR-66 / FR-67 / FR-68 / FR-69 / FR-76 / FR-85 / FR-95 / FR-117 / FR-118 / FR-119 / FR-120 / AC-5 / AC-17 / AC-21 が更新され、AC-28 / AC-29 / AC-30 が追加される。
- [x] AC-127-3: implementation design と AGENT_MOTIVATION_MODEL が create / deactivate の設計に更新される。
- [x] AC-127-4: 影響範囲の「更新する」箇所がすべて反映される。
- [x] AC-127-5: `spec-analyze change` で CRITICAL / HIGH の指摘がない。
- [x] AC-127-6: 実装コードを変更していない。

## Tests

- C-72: 文化が family-level の直接入力であり、個体 stance が Self にあることを確認する。
- C-25: Reflection が文化 seed と stance を preserve する記述を確認する。
- FR-121: create / deactivate の責務と active 0 の扱いを確認する。
- FR-122: 2回の LLM 呼び出しと policy の内部性を確認する。
- FR-123: 停滞・退屈・反復のシグナルと close reason を確認する。
- FR-124: cultureStance と migration の記述を確認する。
- FR-24 / FR-26 / FR-27 / FR-28 / FR-76 / FR-95: 既存要件との整合を確認する。
- AC-28 / AC-29 / AC-30: create / deactivate と cultureStance の test 方針を確認する。
- `spec-analyze change`: 未定義 ID・未参照 ID・上流未反映がないこと。

## 実装メモ

- 2026-11-30: `docs/D2/REQUIREMENTS.md`、`docs/D2/AGENT_MOTIVATION_MODEL.md`、`docs/D2/ARCHITECTURE.md`、`docs/D2/AGENT_EVENT_AND_EXPERIENCE_OVERVIEW.md`、`docs/D2/TEST_STRATEGY.md` を更新した。
- `spec/personal-agent-concept-design-restructured-v2.md` の C-10 / C-72 と、`spec/personal-agent-implementation-design-v2.md` の C-25 / Concern lifecycle 記述を更新した。一次ドキュメントの変更は、ユーザーの「OKです。issueを順番に進めてください」を承認として反映した。
- `trace_check.py`: ERROR 0 / WARN 13。FR-121〜FR-124 のテストは #128〜#132 で追加するため、4件の WARN は本 docs-only Issue では許容した。
- レビュー: `docs/work/reviews/2026-11-30-issue-127.md`、`docs/work/analyze/2026-11-30-change.md`、`docs/work/analyze/2026-11-30-change-rereview.md`。最終確認で CRITICAL / HIGH なし。
- コード変更なし。
