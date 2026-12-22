---
created_at: 2026-11-27
status: done
type: change
plan: []
requirements: [OV-06, OV-11, OV-15]
requires: agent
---

# 109 Concern と Desire を focus・動機・意図へ構造化する

起点：ユーザーとの設計決定（Concern は持続する関心／動機の核、Desire は今回の `[focus] を [intention] したい`）。

## Background

`description` と `whyItMatters` は、関心の核、根拠、会話ログ、予定、手順を同じ自由文へ混在させやすい。Concern は次 Event に残る関心・動機、Desire は今回の意図として区別する OV-06 を、保存形式と Agent Core 出力で明示する。

## Dependencies

- なし

## Scope

- 一次仕様 OV-06 / OV-11 / OV-15 を `Concern.focus + motiveKinds`、`Desire.focus + intention` の形へ更新する。
- Concern の model-facing / persisted schema、proposal・reflection・lifecycle・検索・embedding・Debug 表示を更新する。
- Agent Core の Desire 出力、previousDesire、prompt / skill の説明を更新する。
- concerns table を `focus` と `motive_kinds` の正本へ移行し、既存行を安全に読める形に移す。
- 旧 description / whyItMatters を出力・保存・prompt から削除する。

## Out of scope

- Concern の作成頻度や close policy の再設計。
- motiveKinds による優先度計算。

## 差分

| 種別 | ID | 内容 | 文書 |
|---|---|---|---|
| MODIFIED | OV-06 | Concern を focus と motiveKinds、Desire を focus と intention で表す | docs/D1/PROJECT_OVERVIEW.md |
| MODIFIED | OV-11 | 好奇心などの持続する動機を motiveKinds で表す | docs/D1/PROJECT_OVERVIEW.md |
| MODIFIED | OV-15 | Concern の持続・更新は focus / motiveKinds を対象にする | docs/D1/PROJECT_OVERVIEW.md |

## Implementation notes

- `focus` は一つの持続する関心対象を表す短い自然言語句であり、根拠・履歴・日時・手順・配送先を含めない。
- `motiveKinds` は `curiosity`, `verification`, `relationship`, `commitment`, `expression`, `play`, `self-continuity`, `avoidance` の 1〜3 件とする。根拠の事実は Memory / Concern Activity に残す。
- Desire は `{ focus, intention }`。`intention` は `understand`, `verify`, `explore`, `ask`, `express`, `challenge`, `connect`, `protect`, `avoid`, `play`, `rest` から一つ選ぶ。Action・Tool・配送先・証拠は含めない。
- DB の既存 Concern は description を focus へ移し、motiveKinds は空配列（legacy の未知値）として保存する。新規 writer のみ 1〜3 件を要求する。既存 row の意味を推測して偽の動機を付与しない。

## Acceptance criteria

- [x] AC-109-1: OV-06 / OV-11 / OV-15 が構造化 Concern / Desire の意味と境界を定義する。
- [x] AC-109-2: 新規 Concern と proposal / Reflection 出力は focus と 1〜3 の motiveKinds を必須とし、description / whyItMatters を受け取らない。
- [x] AC-109-3: Agent Core と previousDesire は focus と intention を保存・利用し、自由文 Desire を受け取らない。
- [x] AC-109-4: concerns table・repository・embedding・context tools・Debug UI が新しい正本を参照する。
- [x] AC-109-5: 既存 Concern row は安全に移行され、旧列を Runtime が参照しない。

## Tests

- OV-06: Concern proposal / lifecycle / reflection が focus と motiveKinds の境界を検証する。
- OV-06: Agent Core output と previousDesire が focus と intention を検証する。
- OV-11: curiosity を含む motiveKinds が Concern writer で保存される。
- OV-15: legacy Concern の unknown motiveKinds を reader が安全に扱い、新規 writer が空配列を拒否する。

## 上流への反映

| 文書 | 反映内容 | 状態 |
|---|---|---|
| docs/D1/PROJECT_OVERVIEW.md | OV-06 / OV-11 / OV-15 の構造化形式 | 反映済み |

## 完了記録

- `pnpm db:generate` により `drizzle/0057_known_alex_power.sql` を生成した。DB適用は利用者が `pnpm db:migrate` で行う。
- 旧 Concern row は migration で `description → focus`、`motive_kinds = []` とする。旧 Agent Run JSON は `pnpm concern:shape:migrate -- --apply` で更新する。
- `pnpm typecheck`、`pnpm test`（44 files / 321 tests）、`git diff --check` を完了した。
- 差分分析：`docs/work/analyze/2026-11-27-issue-109.md`。
