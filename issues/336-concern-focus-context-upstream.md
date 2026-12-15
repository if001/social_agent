---
created_at: 2026-12-16
status: created
type: docs
plan: []
requirements: [追加]
requires: human
---

# 336 PersonKnowingProfileのConcern focus要件とsubject選択を文書化する

## Background

Issue 331でPersonKnowingProfileをConcernのfocus作成・focus更新へ渡した。
しかし、`docs/REQUIREMENTS.md`のFR-90 / FR-94はPersonKnowingProfileやfocus候補の重みを定義しておらず、`docs/TEST_STRATEGY.md`にも対応する検証方針がない。
また、eventのないConcern作成、複数subjectのEvent、active Concernのfocus更新で、どのsubjectのprofileを使うかが設計メモにも定義されていない。

spec-analyze `change` の結果: [docs/work/analyze/2026-12-16-change.md](../docs/work/analyze/2026-12-16-change.md)

## Dependencies

なし。

## Scope

- PersonKnowingProfileをConcern focus選択へ使う要件とテスト方針を定める。
- trigger / event / active Concernに応じて、どのsubjectのprofileを使うかを定める。
- 決定を要件・設計・テスト方針へ反映する。

## Out of scope

- Concern focusの実装変更（決定後に別Issueで行う）。
- active Concernの自動close・自動focus変更。

## Implementation notes

人の作業:

- subject選択規則の承認。
- 一次ドキュメントを変更する場合の承認。

エージェントの作業:

- 要件・テスト方針への追記案の作成。
- 影響範囲の調査。

## Acceptance criteria

- [ ] AC-1: PersonKnowingProfileをConcern focus選択に使う要件が、要件IDとテスト方針まで定義されている。
- [ ] AC-2: Concern作成・focus更新で使うsubjectの選択規則がtriggerごとに定義されている。
- [ ] AC-3: 実装が選んでいる既定値と、文書の規則が一致するか、差を解消する実装Issueが作られている。
- [ ] AC-4: spec-analyze changeでCRITICAL / HIGHがない。

## Tests

- FR-90 / FR-94: 要件・テスト方針のトレースが一致すること。
