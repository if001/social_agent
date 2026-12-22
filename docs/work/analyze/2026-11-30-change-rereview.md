# 分析レポート：change 再レビュー（2026-11-30）

## 対象

| 項目 | 内容 |
|---|---|
| 段階 | change（#127 文書変更の再レビュー） |
| 基準 | `spec/personal-agent-concept-design-restructured-v2.md`、`spec/personal-agent-implementation-design-v2.md` |
| 照合した成果物 | Issue #127、`git diff main`（対象7文書）、`docs/D2/REQUIREMENTS.md`、`docs/D2/AGENT_MOTIVATION_MODEL.md`、`docs/D2/ARCHITECTURE.md`、`docs/D2/AGENT_EVENT_AND_EXPERIENCE_OVERVIEW.md`、`docs/D2/TEST_STRATEGY.md`、後続 Issue #128〜#132、設計メモ、前回レポート `docs/work/analyze/2026-11-30-change.md` |
| 対象のコミット | `316262dea04a3fbbc2ad54f5ad0b118f0fb9bba7`（main と同一。変更は未コミットの作業ツリー差分） |

注記：`scripts/generate-culture-stance-migration.ts` と `scripts/data/` は未追跡であり、#127 の Out of scope（実装コードを変更しない）に対する diff 外の実装物である。追跡文書の差分を対象にする（前回レポートと同じ扱い）。

## 要約

| 重大度 | 件数 |
|---|---|
| CRITICAL | 1 |
| HIGH | 2 |
| MEDIUM | 3 |
| LOW | 1 |

機械検査：ERROR 0 件 / WARN 13 件 / INFO 28 件

## 前回指摘の検証

| # | 前回の重大度 | 状態 | 根拠 |
|---|---|---|---|
| 1 | CRITICAL | **未解消（残存）** | 正本文書・要件から旧 `Concern proposal` 経路はほぼ削除されたが、implementation design §19 に `concernProposals?: ConcernProposal[]` と「ConcernはToolによるrun-localな提案として扱う」が残る（#1） |
| 2 | HIGH | 解消 | `docs/D2/REQUIREMENTS.md:204` の FR-76 が「deactivate → createの結果に現在の具体的Desireが生じた場合だけ発話でき、create又はno-opでは`no-external-action`」へ更新された |
| 3 | HIGH | 解消 | `spec/personal-agent-concept-design-restructured-v2.md:618` が「`deactivate`で再検討し、`closed`なら`create`で次を作る」へ更新された |
| 4 | HIGH | 解消 | `docs/D2/AGENT_MOTIVATION_MODEL.md:382` が family-level 直接入力と Self の `cultureStance` に更新され、図（`:30-31`、`:125`、`:132-133`）から Agent Core 起点の Concern proposal が消えた。ただし同一節に新しい矛盾が残る（#4） |
| 5 | MEDIUM | 解消 | `docs/D2/REQUIREMENTS.md:55`、`:59` が「Concern lifecycleの状態更新」「deactivate → createに限定したmaintenance loop」へ更新された |
| 6 | MEDIUM | **未解消** | concept design `:111`、`:584` が今も「進展・明確な満足・明確な価値喪失だけ」で、`:268` と FR-95 / FR-123 の停滞・退屈・反復条件を反映していない（#2） |
| 7 | MEDIUM | 部分解消 | concept C-72 `:702` は「現在はReflectionで変更せず、将来の更新は別の経路」へ修正されたが、AGENT_MOTIVATION_MODEL `:382` に「経験で変わる」が残る（#4） |
| 8 | MEDIUM | 解消 | AC-28 / AC-29 / AC-30 が `docs/D2/REQUIREMENTS.md:284-286` に追加され、#128〜#132 の frontmatter `requirements:` が FR-121〜FR-124 を参照する（`issues/128-concern-lifecycle-deactivate-review.md:6`、`issues/129-concern-lifecycle-create-policy.md:6`、`issues/130-migrate-concern-creation-callers.md:6`、`issues/131-culture-stance-self-migration.md:6`、`issues/132-concern-lifecycle-evaluation.md:6`）。テストコードは未追加（後述） |
| 9 | MEDIUM | 部分解消 | C-25 の文書は implementation design に訂正され、影響範囲に ARCHITECTURE / AGENT_EVENT / TEST_STRATEGY / AGENT_MOTIVATION が入った。一方、差分表と AC-127-2 が実際に変更した FR-44 / FR-56 / FR-85 / AC-17 を列挙せず、FR-66 も差分表にはない（影響範囲のみ）。このため AC-127-2 / AC-127-4 ではこれらの変更を検証できない（#5） |
| 10 | MEDIUM | 解消（引用箇所） | ARCHITECTURE `:122`、`:152`、`:168`、`:201`、AGENT_EVENT `:106`、`:142`、TEST_STRATEGY `:148-153` は更新された。ただし TEST_STRATEGY `:19-20` に旧 exploration mode の記述が残る（#6） |

**前回 CRITICAL / HIGH の結論**：HIGH #2・#3・#4 は解消。CRITICAL #1 は §19 の残存により**未解消**。したがって AC-127-5（CRITICAL / HIGH がない）は満たさない。

## 指摘

| # | 重大度 | 観点 | 内容 | 根拠 | 直す側の候補 |
|---|---|---|---|---|---|
| 1 | CRITICAL | A | implementation design §19 が旧 Concern proposal 経路を今も定義する。`AgentRunResult` に `concernProposals?: ConcernProposal[]` が残り、本文も「ConcernはToolによるrun-localな提案として扱う」とする。同文書 §20 の C-24（create / deactivate が別 lifecycle commit で確定）と FR-85（Agent Core は Tool で提案しない）に反し、`ConcernProposal` 型は spec 内で定義されない参照になる。前回 CRITICAL #1 の残存 | `spec/personal-agent-implementation-design-v2.md:588`、`:597`（対比：同 `:601`、`:629`、`docs/D2/REQUIREMENTS.md:155` FR-23、`:216` FR-85、`:185` FR-33、`:289` AC-5） | 上流（要承認） |
| 2 | HIGH | A, B | concept design の Experience Integration 記述が、deactivate の拡張条件を反映していない。§4 と §21 は「進展・明確な満足・明確な価値喪失があった場合だけ」Focus Concern を更新できるとし、同じ文書 `:268` と FR-95 / FR-123 が認める停滞・退屈・反復・継続期間による deactivate と食い違う。前回 MEDIUM #6 が未解消 | `spec/personal-agent-concept-design-restructured-v2.md:111`、`:584`（対比：同 `:268`、`docs/D2/REQUIREMENTS.md:161` FR-95、`:164` FR-123） | 上流（要承認） |
| 3 | HIGH | A, D | Reflection が deactivate 後に create を呼ぶかで文書が割れている。implementation design `:363` は「Experience IntegrationとReflectionはdeactivate後にcreateを呼ぶ」、#130 は AC-130-3 で「Experience Integration / Reflection が deactivate 後に create を呼ぶ」とする一方、同 spec `:747` と FR-44 は「Reflectionは新規Concernを作成しない」、TEST_STRATEGY は「新規作成を拒否すること」を test 観点にする。実装・test の前提が衝突する | `spec/personal-agent-implementation-design-v2.md:363` vs `:747`、`docs/D2/REQUIREMENTS.md:201` FR-44、`docs/D2/TEST_STRATEGY.md:153`、`issues/130-migrate-concern-creation-callers.md:37-39`、`:72`、設計メモ `§3.5`（`:323`） | 下流（FR-44 / TEST_STRATEGY の文言）＋上流の統一（要承認） |
| 4 | MEDIUM | D | AGENT_MOTIVATION_MODEL の「共有文化」節が、`cultureStance` を「経験で変わる」としつつ、同じ節で「Reflectionは…`cultureStance`を変更しない」とする。C-72 は「現在はReflectionで変更せず、将来の更新は別の経路」、設計メモは Phase 2 で更新可否を決めるとするため、現時点で stance を変える経路がない。前回 MEDIUM #7 の下流残存 | `docs/D2/AGENT_MOTIVATION_MODEL.md:382`、`spec/personal-agent-concept-design-restructured-v2.md:702`、`docs/D2/REQUIREMENTS.md:276` FR-124 | 下流 |
| 5 | MEDIUM | E | #127 の差分表・影響範囲・AC-127-2 が、実際に変更した FR-44 / FR-56 / FR-85 / AC-17（および差分表では FR-66）を列挙していない。AC-127-2 の列挙だけではこれらの変更を検証できず、AC-127-4 の照合対象にもならない。影響範囲の行番号も一部ずれる（ARCHITECTURE `:184`、TEST_STRATEGY `:149-153`、AGENT_MOTIVATION `:125` / `:132` が未記載）。前回 MEDIUM #9 の部分残存 | `issues/127-concern-lifecycle-create-deactivate-docs.md:28-57`、`:67-74`、`:136`（対比：`docs/D2/REQUIREMENTS.md:201` FR-44、`:244` FR-56、`:216` FR-85、`:305` AC-17、`:167` FR-66） | 下流（Issue） |
| 6 | MEDIUM | D | TEST_STRATEGY の Unit / contract 層の記述が旧 `explorationMode` のまま。「idle探索モードのEvent伝播、成功時の巡回、失敗時の維持」「探索モード選択の具体化」は、FR-26 の「idleは探索modeを記録しない」「永続的なmodeやcursor、固定順の巡回は持たない」と矛盾する。FR 表の FR-26 要約も「idle 探索モード」のまま | `docs/D2/TEST_STRATEGY.md:19-20`、`:154`（対比：`docs/D2/REQUIREMENTS.md:158` FR-26） | 下流 |
| 7 | LOW | D | AGENT_MOTIVATION_MODEL の2つ目の図で、`CL[Concern lifecycle create / deactivate]` が `CATALOG` からしか入力されず、出力辺を持たないまま `CL2[Concern lifecycle deactivate → create]` と同じラベルで二重に現れる。create / deactivate から State への commit は `CL2` 側だけで描かれ、catalog が lifecycle を作るようにも読める | `docs/D2/AGENT_MOTIVATION_MODEL.md:125`、`:132-133` | 下流 |

## FR-121〜FR-124 のテストコードについて

`trace_check` の WARN 4件（FR-121〜FR-124 を参照するテストがない）は残る。`tests/unit/concern-lifecycle.test.ts` と `tests/unit/culture.test.ts` は存在するが、新 ID を参照する test はまだない。

これは **docs-only の #127 としては許容できる**。理由は、#127 がテスト・コードを変更しないと明記し、後続の #128（deactivate）、#129（create）、#130（呼び出し元移行）、#131（cultureStance migration）、#132（評価 scenario）が実装と test を持つため。ただし WARN を解消するには、いずれかの実装 Issue の test が FR-121〜FR-124 を参照する必要がある。#132 の `Tests` 節は FR-121〜FR-124 を明記していない（frontmatter と AC-132-2/3/4 には含む）ため、実装時に test へ ID を付けるか、#132 の Tests 節へ追記すると追跡しやすい。

## Issue 化を推奨する指摘

- #1：implementation design §19 の旧 Concern proposal 定義の削除。一次ドキュメントの修正を含むため、ユーザーの承認が必要。
- #2：concept design `:111` / `:584` の deactivate 条件の追記。一次ドキュメントの修正を含むため、ユーザーの承認が必要。
- #3：FR-44 / TEST_STRATEGY と implementation design `:363` / #130 の Reflection create 記述の統一。上流文言の決定に承認が必要。
- #5：#127 の差分表・AC-127-2 に FR-44 / FR-56 / FR-85 / AC-17 / FR-66 を追加し、影響範囲の行番号を実差分へ合わせる。#127 内で完了できる。
- #4, #6, #7：#4 と #6 は下流文書の追記、#7 は図の整理。いずれも #127 内で完了できる。

## 機械検査の結果

```
ERROR 0 件 / WARN 13 件 / INFO 28 件
```

WARN（13件）：

| 種類 | ID | 場所 |
|---|---|---|
| 要件を参照するテストがない | FR-121 | docs/D2/REQUIREMENTS.md:162 |
| 要件を参照するテストがない | FR-122 | docs/D2/REQUIREMENTS.md:163 |
| 要件を参照するテストがない | FR-123 | docs/D2/REQUIREMENTS.md:164 |
| 要件を参照するテストがない | FR-124 | docs/D2/REQUIREMENTS.md:276 |
| 要件を参照するテストがない | FR-64 | docs/D2/REQUIREMENTS.md:257 |
| 要件を参照するテストがない | FR-70 | docs/D2/REQUIREMENTS.md:169 |
| 要件を参照するテストがない | FR-74 | docs/D2/REQUIREMENTS.md:252 |
| 要件を参照するテストがない | FR-75 | docs/D2/REQUIREMENTS.md:253 |
| 由来（上流 ID）がない | FR-82 | docs/D2/REQUIREMENTS.md:206 |
| 由来（上流 ID）がない | FR-85 | docs/D2/REQUIREMENTS.md:216 |
| 要件を参照するテストがない | FR-85 | docs/D2/REQUIREMENTS.md:216 |
| 由来（上流 ID）がない | FR-93 | docs/D2/REQUIREMENTS.md:211 |
| 由来（上流 ID）がない | NFR-23 | docs/D2/REQUIREMENTS.md:268 |

新規は FR-121〜FR-124 の4件のみ。既存9件は main と同一で、今回の変更による増加ではない。INFO は28件（AC-28 / AC-29 / AC-30 の「受け入れ条件を参照するテストがない」3件が新規）。未定義 ID 参照・所有文書内の重複定義はない。
