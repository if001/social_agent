---
created_at: 2026-12-17
status: done
type: change
plan: []
requirements: [FR-95, FR-123]
requires: agent
---

# 352 Concern ReviewでMoodとplayの反復をclose根拠にする

## Background

Concern ReviewはkeepReviewCountと今回の経験だけを入力にし、Moodを使っていなかった。しりとりのように具体的な次手番が残る遊びでは、keepが続き、boredで閉じる条件もkeepReviewCount 5回以上に固定されていた。

## Scope

- Concern Reviewのsignalsへ現在のMoodを追加する。
- boredはMoodのboredom、同じplay・Concernの反復、又は関心の薄れから、keepReviewCountが少なくてもcloseできるようにする。
- 具体的な次行為があっても、boredの根拠がある場合はcloseを優先できるようにする。
- Concern作成policyで、前回close理由がboredの場合又はMoodのboredomが高い場合に同じplay・Concernを避け、distantを優先する。
- testとRequirementを更新する。

## Out of scope

- Concernの自動closeをコードで強制すること。
- Concern作成処理への新しい入力追加。Moodと前回Concernはすでに渡されている。
- concern-formationの起動条件変更。

## Acceptance criteria

- [x] AC-1: Concern Reviewの入力にMoodが含まれる。
- [x] AC-2: boredはkeepReviewCountが少なくてもcloseできる。
- [x] AC-3: 具体的な次行為があってもboredでcloseできる。
- [x] AC-4: create policyが前回のbored又はMoodのboredomを使ってdistantを選ぶ。
- [x] AC-5: testが通る。

## Tests

- FR-95, FR-123: Concern Review signals、prompt、integration repository。
- FR-122: 作成policy prompt。


## 実装メモ

- `ConcernReviewSignals`へ現在のMoodを追加し、Postgres repositoryが`agent_states.mood_vector`を読むようにした。
- Concern Reviewのpromptで、boredはMoodのboredom、同じplay・Concernの反復、又は関心の薄れからcloseできるようにした。
- boredはkeepReviewCountが5回以上でなくても、外部の事実根拠がなくても選べる。
- 具体的な次行為が残っていても、boredの根拠がある場合はcloseを優先できる。
- Concern作成policyで、前回close理由がboredの場合又はMoodのboredomが高い場合、distantを優先するようにした。
- createへMoodと前回Concernを渡す処理は既存のままで、入力を追加していない。
- unit全体401件、evaluation 7件、integration concern-deactivation 4件が成功した。
