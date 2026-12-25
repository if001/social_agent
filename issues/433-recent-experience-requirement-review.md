---
created_at: 2026-12-26
status: done
type: change
plan: []
requirements: [FR-29, FR-30, FR-37, NFR-1]
requires: agent
---

# 433 Recent Experienceを前提とする要件文とテスト割当を確認する

## Background

Issue 231でAgent Coreの`recentExperiences`が削除され、Issue 251で`previousAssessment`が削除された。しかし、FR-29、FR-30、FR-37、NFR-1とTEST_STRATEGYには、削除前のRecent Experienceを現在の機能として参照する記述が残っている。Issue 432ではFR-115のAgent Core prompt viewだけを扱い、これらの要件は変更しなかった。

D1とARCHITECTUREに残るRecent Experience用Tool投影の表現と、detailed-designのMood記述も、旧語彙の整理対象としてここで確認する。

## Scope

- FR-29、FR-30、FR-37、NFR-1の記述が現在の履歴・Tool Result viewと一致するか確認する
- 現在も必要な振る舞いなら実装とテストを追加し、不要なら要件を廃止するか文書を訂正する
- TEST_STRATEGYの対応表を実態に合わせる
- D1 / ARCHITECTUREのRecent Experience用Tool投影の表現と、D1 / D2のMood記述も現行実装に合わせて確認する

## Acceptance criteria

- [x] AC-433-1: 各要件が現行実装を表すか、廃止として明示される。
- [x] AC-433-2: 残した振る舞いを検証するテストがある。
- [x] AC-433-3: trace_checkのERROR/WARNが増えない。

## 確認結果

- FR-29とFR-30はIssue 231で削除されたRecent Experienceを前提とするため、廃止として明示した。対応するテスト名からFR-29 / FR-30を取り除き、TEST_STRATEGYの該当行を削除した。
- `recent-experience`は現在もToolResultDestinationの名前として実装に残るが、Recent Experienceという保存先はない。通常のTool履歴は`conversation-history`、修復・回復の証拠とExperience Integrationの事実根拠は`recent-experience`投影を使う。FR-37、NFR-1、D1 / ARCHITECTUREの記述をこの実際の投影先に合わせて書き直した。
- Moodはsrcに実装がなく、Issue 367で削除済みだった。D2の設計・詳細設計は既存のIssue 413、D1のOV-07 / OV-15とTEST_STRATEGYはIssue 434で扱う。

## 上流への反映

- `docs/D2/REQUIREMENTS.md`: FR-29とFR-30を廃止した要件の節へ移し、FR-37とNFR-1を実際のTool投影の記述へ更新した。
- `docs/D2/TEST_STRATEGY.md`: 廃止したFR-29 / FR-30のテスト割当と、実装のない重複排除・Recent Observationの記述を削除した。
- `docs/D2/ARCHITECTURE.md`: ADR-3から廃止したFR-29 / FR-30を外し、Tool投影の記述を実際の投影先へ合わせた。`docs/D1/PROJECT_OVERVIEW.md`の同じ記述も更新した（承認済みの文書整合の継続）。
- `tests/unit/experience-integration.test.ts`: removedのrecentExperiencesを注入して別の検証をすり抜けていたテストを、現行のstrictなAgentCoreInputのround-tripと削除済みfieldの拒否を検証する内容へ書き直した。旧FR-29 / FR-30のラベルはテスト名から外した。

## 実装メモ

- 実装変更は行っていない。FR-29 / FR-30は廃止、FR-37 / NFR-1と`recent-experience`投影は現行として維持した。
- Moodは実装に存在しないため、文書更新はIssue 434で扱う。
- レビュー記録: `docs/work/reviews/2026-12-26-issue-433.md`
- 分析記録: `docs/work/analyze/2026-12-26-433-change.md`

## 検証

- `trace_check`: ERROR 0 / WARN 0 / INFO 45
- `tsc --noEmit`: 成功
- Unit + Contract: 73ファイル / 537テスト成功
- System: 15ファイル / 91テスト成功
- Integration: 21ファイル / 171テスト成功
