---
created_at: 2026-12-15
status: done
type: change
plan: []
requirements: [FR-90, FR-94]
requires: agent
---

# 331 Concern focus選択へPersonKnowingProfileを反映する

## Background

PersonKnowingProfileはAttentionとDesireへ渡っているが、Concernのfocus選択には使っていない。

## Dependencies

- 324
- 308
- 310

## Scope

- ConcernFocusContextへsubjectIdとPersonKnowingProfileを渡す。
- Concern作成・focus更新のpromptでbasicCoverage / topicBreadth / topicDepth / personModelCoverageを使う。
- active Concernの強制close・focus書き換えは行わない。
- ConcernCreationContextを新Self shapeへ対応させる。
- testを追加する。

## Out of scope

- active Concernの自動変更。
- Debug UI（332）。
- evaluation（333）。

## Acceptance criteria

- [x] AC-1: Concern作成時にprofileが渡される。
- [x] AC-2: profileに応じて人物関心・興味関心の候補重みが変わる。
- [x] AC-3: active Concernは強制変更されない。
- [x] AC-4: testが通る。

## Tests

- FR-90 / FR-94: concern create unit / integration test。


## 実装メモ

- ConcernFocusContextにsubjectId、basicGaps、4指標、profile不足から計算した正規化weightsを追加した。
- weightsとbasicGapsは作成・focus更新のpromptとmodel inputへ渡し、subjectIdはmodel inputへ渡さない。
- basicGapsはbasicCoverage対象fieldだけに限定し、age / livingSituationは含めない。
- focus更新ではuser-mainを優先し、なければrelationship subjectを安定順で選ぶ。
- 作成時はEvent subjectがあれば最初の非self subject、Eventがない場合はuser-mainのprofileを使う。
- active Concernの強制close・focus書き換えは行わない。
- テスト: unit / integrationのConcern作成・update・profile計算・weights差分。
- レビュー: docs/work/reviews/2026-12-16-issue-331.md
- 上流の未決: 要件・テスト方針のprofile定義とsubject選択規則はIssue 336で追跡する。
