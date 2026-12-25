---
created_at: 2026-12-26
status: created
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

- [ ] AC-433-1: 各要件が現行実装を表すか、廃止として明示される。
- [ ] AC-433-2: 残した振る舞いを検証するテストがある。
- [ ] AC-433-3: trace_checkのERROR/WARNが増えない。
