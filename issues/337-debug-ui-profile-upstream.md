---
created_at: 2026-12-16
status: done
type: docs
plan: []
requirements: [追加]
requires: agent
---

# 337 Debug UIのprofile表示とbasicRamp方針を要件・設計へ反映する

## Background

Issue 332でDebug UI State pageにPersonKnowingProfileの全指標、displayStage、selfのcommitments、person_models由来relationship表示を追加した。
しかし、`docs/D2/REQUIREMENTS.md`のNFR-12、`docs/D2/DEBUG_UI.md`のState項目、`docs/D2/TEST_STRATEGY.md`はこれらの表示を定義していない。
また、設計メモはState pageに`basicRamp`を表示するとしているが、Debug UIはbot別の`AttentionWeights`を取得できないためIssue 332では表示から外した。この判断も上流文書に記録されていない。

spec-analyze `change` の結果: [docs/work/analyze/2026-12-16-332-change.md](../docs/work/analyze/2026-12-16-332-change.md)

## Dependencies

なし。

## Scope

- Debug UIのPersonKnowingProfile表示項目とテスト方針を定義する。
- Debug UIのself / relationship表示を現在のperson_models modelへ合わせる。
- basicRampを表示するか、表示しないかを決定し、その理由を記録する。
- 決定を要件・設計・テスト方針へ反映する。

## Out of scope

- Debug UI実装の変更（決定後に別Issueで行う）。
- evaluation scenario（333）。

## Implementation notes

人の作業:

- Debug UIの表示項目とbasicRamp表示方針の承認。
- 一次ドキュメントを変更する場合の承認。

エージェントの作業:

- 要件・設計・テスト方針への追記案の作成。
- 影響範囲の調査。

## Acceptance criteria

- [x] AC-1: Debug UIのprofile指標・self・relationship表示が要件と設計に定義されている。
- [x] AC-2: basicRampの表示有無と理由が設計に記録されている。
- [x] AC-3: TEST_STRATEGYのNFR-12が新しいDebug UI検証を参照している。
- [x] AC-4: spec-analyze changeでCRITICAL / HIGHがない。

## Tests

- NFR-12: Debug UIの表示項目とテスト方針がトレースできること。


## 実装メモ

- `docs/D2/REQUIREMENTS.md` NFR-12へDebug UIのself / relationship / PersonKnowingProfile表示を追記した。
- `docs/D2/DEBUG_UI.md` State pageへ全profile指標とdisplayStageを追記し、basicRampはbot別AttentionWeightsを取得できないため表示しない理由を記録した。
- `docs/D2/TEST_STRATEGY.md` NFR-12の検証対象にprofile unit / integration testを追加した。
- 設計メモのState page一覧からbasicRampを外し、Continuous Drive計算には残した。
- spec-analyze change: CRITICAL 0 / HIGH 0。
- 下流文書（REQUIREMENTS / DEBUG_UI / TEST_STRATEGY）のみの変更で、一次ドキュメント変更は不要。spec-analyze changeはHIGH 0のため、エージェント作業として完了した。
