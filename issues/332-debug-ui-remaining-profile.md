---
created_at: 2026-12-15
status: done
type: change
plan: []
requirements: [NFR-12]
requires: agent
---

# 332 Debug UIのprofile指標とself / relationship表示を完成させる

## Background

Event画面のprofile / scoreとState画面の基本metricsは表示済みだが、
deficit、topicCount、clusterCount、displayStageが不足している。
またDebug UIのself / relationship表示は旧field・旧relationshipsを参照している。

## Dependencies

- 324
- 328
- 320

## Scope

- State pageへpersonCoverage / personDeficit / nameDeficit / basicDeficit / clusterCount / topicCount / displayStageを表示する。
- Debug UIのself表示をcharacter / values / communicationStyle / boundaries / commitmentsへ変更する。
- Debug UIのrelationships表示をperson_modelsへ変更する。
- testを更新する。

## Out of scope

- evaluation scenario（333）。

## Acceptance criteria

- [x] AC-1: State pageでprofileの全指標を確認できる。
- [x] AC-2: self / relationshipがperson_models由来で表示される。
- [x] AC-3: displayStageは表示専用である。
- [x] AC-4: testが通る。

## Tests

- NFR-12: debug-ui unit / integration test。


## 実装メモ

- State pageにpersonCoverage / personDeficit / nameDeficit / basicDeficit / clusterCount / topicCount / displayStageを追加した。
- displayStageは`src/debug-ui/person-knowing-profile.ts`の表示専用関数で、Attention / Desire / Concern判定には使わない。
- self表示はperson_modelsのcharacter / values / communicationStyle / boundariesと、agent_statesのcommitmentsを表示する。
- relationship表示はperson_modelsから生成したviewを使う。
- basicRampはbot別AttentionWeightsをDebug UIが取得できないため表示しない。設計上の扱いはIssue 337で追跡する。
- テスト: Debug UI unit 2ファイル、debug-ui-repository integration。
- レビュー: docs/work/reviews/2026-12-16-issue-332.md
- 上流: Issue 337（Debug UIのprofile表示とbasicRamp方針）
