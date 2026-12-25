---
created_at: 2026-12-26
status: done
type: change
plan: []
requirements: [FR-9, D-60]
requires: human
---

# 435 受け身のやり取りだけを anger の根拠にしない

## Background

Issue 353で、ProcessStateの`continuousEngagement`と`selfInitiatedRatio`からsituationへのangerを生成する規則を追加した。これは、身体を持たないAgentの観測可能なプロセス状態を否定的な感情へ反映するためのものだった。

しかし、この規則は「直近windowにmessage-receivedが3件以上あり、internal Eventの比率が25%以下」というイベント数の偏りだけでangerを作る。ユーザーが説明を重ねる、Agentが順番に確認する、相手の話を聞くといった通常の受け身のやり取りでも発火し得る。また、D2の感情設計では anger は価値・境界の侵害に対応するため、受け身さだけを anger とするのは意味づけとしても飛躍がある。

2026-12-26の設計相談で、ユーザーは「受け身のやり取りが続くだけでは anger を生成せず、価値・境界・意図への具体的な妨害を現在のEventとContextから評価できる場合だけ anger とする」方針を承認した。

## Dependencies

- Issue 353（done。この規則を導入した変更）

## Scope

- ProcessStateの`continuousEngagement >= 3 && selfInitiatedRatio <= 0.25`によるanger生成を削除する。
- 同じ条件から作っている`受け身のやり取り`のAttention/R_t候補と、`現在の会話の進み方`の感情対象ラベル補完を削除する。
- `continuousEngagement`と`selfInitiatedRatio`は観測値として残し、自動的なanger生成や感情対象の補完には使わない。
- anger は現在のEventとContextから、価値・境界・意図が具体的に妨げられたとAgent Coreが評価できる場合だけ返す。受け身のやり取りが続くだけでは anger にしない。
- D2の要求・設計・Test StrategyとAgent Core promptをこの方針へ合わせる。
- 回帰テストを更新し、受け身のやり取りだけでは anger が生成されないこと、既存の反復boredomは維持されることを確認する。

## Out of scope

- ProcessStateの`continuousEngagement`、`selfInitiatedRatio`観測項目自体の削除。
- 数値だけから「価値・境界・意図の妨害」を自動判定する新しいProcessState signalの追加。
- 新しい感情種別の追加。
- anger の表現抑制やAction制約の変更。

## Implementation notes

- `D-60`を感情・動機設計へ追加し、実装はこの決定に従う。
- Agent Coreの意味評価を anger の正本とし、ProcessStateから anger を重複生成しない。
- D1のOV-07関連本文は、利用者承認（2026-12-26「方針はOK」）を得たうえで同じ方針へ更新する。
- 人の作業: D1変更の承認（2026-12-26に取得済み）。エージェント作業: D1/D2文書と実装・テストの更新。

## 差分

| 種別 | ID | 内容 | 文書 |
|---|---|---|---|
| MODIFIED | FR-9 | ProcessStateの受け身だけによるanger生成を削除し、angerは現在のEventとContextで価値・境界・意図の具体的な妨害を評価した場合だけ返す | `docs/D2/REQUIREMENTS.md` |
| MODIFIED | OV-07（関連本文） | ProcessStateの会話状況anger記述をD-60へ合わせる（ユーザー承認済み） | `docs/D1/PROJECT_OVERVIEW.md` |
| ADDED | D-60 | 受け身のやり取りだけを anger の根拠にしない。anger は価値・境界・意図への具体的な妨害を意味評価した場合だけ返す | `docs/D2/design/emotion-motivation/motivation.md` |

## 影響範囲

検索した語：`受け身`、`continuousEngagement`、`selfInitiatedRatio`、`現在の会話の進み方`、`受け身のやり取り`、`situationへのanger`

| 場所 | 内容 | 対応 |
|---|---|---|
| `docs/D2/REQUIREMENTS.md` FR-9 | ProcessStateが受け身からangerを作る記述 | 更新する |
| `docs/D2/design/emotion-motivation/motivation.md` | ProcessState/R_tの受け身、anger生成、感情対象ラベルの記述 | 更新しD-60を追加する |
| `docs/D2/ARCHITECTURE.md` | ProcessStateが会話状況への評価を作る要約 | 更新する |
| `docs/D2/design/system-implementation.md` | ProcessStateが会話状況への評価を作る現行注記 | 更新する |
| `docs/D1/PROJECT_OVERVIEW.md` OV-07関連本文 | ProcessStateが会話状況へのangerを作る記述 | 更新する（ユーザー承認済み） |
| `docs/D2/TEST_STRATEGY.md` | ProcessStateが会話の状況への感情評価を作るという検証方針 | 更新する |
| `src/application/process-state.ts` | 受け身条件によるanger appraisal | 削除する |
| `src/application/continuous-drive-attention.ts` | 受け身条件による`受け身のやり取り`のR_t候補 | 削除する |
| `src/application/emotion-target-context.ts` | 受け身条件による`現在の会話の進み方`ラベル補完 | 削除する |
| `src/infrastructure/agent/deep-agent-prompt.ts` | 受け身の会話をangerにするprompt指示 | 更新する |
| `tests/unit/process-state.test.ts` | 受け身からangerを作る期待 | 期待を反転し、既存のboredomは維持する |
| `tests/unit/continuous-drive-attention.test.ts` | `受け身のやり取り`R_t候補の期待 | 候補を作らないことを確認する |
| `tests/unit/desire-selector-prompt.test.ts` | 受け身からsituation target labelを作る期待 | ラベルを作らないことを確認する |
| `tests/unit/agent-core-procedure.test.ts` | promptの受け身anger指示の期待 | 新しい指示へ更新する |
| `docs/D2/design/emotion-motivation/emotion.md` | 感情の定義 | 変更しない（受け身angerの記述なし） |

## 上流への反映

| 文書 | 反映内容 | 状態 |
|---|---|---|
| `docs/D1/PROJECT_OVERVIEW.md` | OV-07関連本文のProcessState説明をD-60へ合わせる。ユーザー承認（2026-12-26「方針はOK」）済み | 反映済み |

## Acceptance criteria

- [x] AC-435-1: `continuousEngagement >= 3 && selfInitiatedRatio <= 0.25`だけを根拠にProcessStateがangerを生成しない。
- [x] AC-435-2: 同じ条件から`受け身のやり取り`のAttention/R_t候補と`現在の会話の進み方`の感情対象ラベルを作らない。
- [x] AC-435-3: FR-9、D-60、motivation、Test Strategyが「受け身だけでは anger にしない。anger は価値・境界・意図への具体的な妨害の意味評価で返す」と整合する。
- [x] AC-435-4: Agent Core promptが、受け身のやり取りだけを anger の根拠にせず、価値・境界・意図への具体的な妨害を評価する指示になっている。
- [x] AC-435-5: 受け身条件でanger・受け身Attention候補・situation target labelが生成されず、従来の反復boredomが維持される回帰テストがある。
- [x] AC-435-6: 差分が正の文書に反映され、上流への反映はすべて「反映済み」または「不要」になっている。
- [x] AC-435-7: `spec-analyze change`でCRITICALとHIGHの指摘がなく、`trace_check`のERROR/WARNが増えない。

## Tests

- FR-9: 同じ意図・同じTool結果の反復は引き続きboredomになる。
- FR-9: `continuousEngagement >= 3`かつ`selfInitiatedRatio <= 0.25`でも angerが生成されない。
- FR-9: 同じ受け身条件で`受け身のやり取り`のR_t候補が生成されない。
- FR-9: 同じ受け身条件で`現在の会話の進み方`のtargetLabelが自動補完されない。
- FR-9: Agent Core promptが受け身だけをangerの根拠にせず、価値・境界・意図への具体的な妨害を評価することを示す。

## 実装メモ

- ProcessStateの受け身条件によるanger appraisalを削除した。
- 同じ条件の`受け身のやり取り`R_t候補と`現在の会話の進み方`targetLabel補完も削除した。
- `continuousEngagement`、`selfInitiatedRatio`の観測項目自体は残し、anger・Attention・感情対象ラベルへ自動接続しない。
- Agent Core promptは、受け身だけをangerの根拠にせず、価値・境界・意図の妨害をEvent/Contextから評価する指示へ変更した。
- レビュー記録: `docs/work/reviews/2026-12-26-issue-435.md`
- 分析記録: `docs/work/analyze/2026-12-26-435-change.md`
- 検証: `tsc --noEmit`成功、Unit + Contract 73ファイル/537テスト、System 15ファイル/91テスト、Integration 21ファイル/171テスト成功。`trace_check` ERROR 0 / WARN 0 / INFO 45、`git diff --check`成功。
- 最終spec-analyze change: CRITICAL 0 / HIGH 0 / MEDIUM 0 / LOW 0。最終コードレビュー: 残るCRITICAL/HIGH/MEDIUMなし。
