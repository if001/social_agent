---
created_at: 2026-12-15
status: created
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

- [ ] AC-1: State pageでprofileの全指標を確認できる。
- [ ] AC-2: self / relationshipがperson_models由来で表示される。
- [ ] AC-3: displayStageは表示専用である。
- [ ] AC-4: testが通る。

## Tests

- NFR-12: debug-ui unit / integration test。
