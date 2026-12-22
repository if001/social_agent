---
created_at: 2026-12-16
status: done
type: change
plan: []
requirements: [追加]
requires: agent
---

# 336 PersonKnowingProfileのConcern focus要件とsubject選択を文書化する

## Background

Issue 331でPersonKnowingProfileをConcernのfocus作成・focus更新へ渡した。
しかし、`docs/D2/REQUIREMENTS.md`のFR-90 / FR-94はPersonKnowingProfileやfocus候補の重みを定義しておらず、`docs/D2/TEST_STRATEGY.md`にも対応する検証方針がない。
また、eventのないConcern作成、複数subjectのEvent、active Concernのfocus更新で、どのsubjectのprofileを使うかが設計メモにも定義されていない。

spec-analyze `change` の結果: [docs/work/analyze/2026-12-16-change.md](../docs/work/analyze/2026-12-16-change.md)

## Dependencies

なし。

## Scope

- PersonKnowingProfileをConcern focus選択へ使う要件とテスト方針を定める。
- trigger / event / active Concernに応じて、どのsubjectのprofileを使うかを定める。
- 決定を要件・設計・テスト方針へ反映する。
- 決定したsubject選択順を実装し、Unit / Integration testで確認する。

## Out of scope

- active Concernの自動close・自動focus変更。

## Implementation notes

人の作業:

- subject選択規則の承認。
- 一次ドキュメントを変更する場合の承認。

エージェントの作業:

- 要件・テスト方針への追記案の作成。
- 影響範囲の調査。

## Acceptance criteria

- [x] AC-1: PersonKnowingProfileをConcern focus選択に使う要件が、要件IDとテスト方針まで定義されている。
- [x] AC-2: Concern作成・focus更新で使うsubjectの選択規則がtriggerごとに定義されている。
- [x] AC-3: 実装が選んでいる既定値と、文書の規則が一致するか、差を解消する実装Issueが作られている。
- [x] AC-4: spec-analyze changeでCRITICAL / HIGHがない。

## Tests

- FR-90 / FR-94: 要件・テスト方針のトレースが一致すること。


## 実装メモ

- FR-97としてConcern focusのprofileとsubject選択規則を要件へ追加した。
- 設計メモとTEST_STRATEGYへ同じ規則と検証層を反映した。
- Event subjectはJavaScript文字列昇順（UTF-16 code unit）、Eventなしはuser-main、self-onlyはprofileなし、focus更新はuser-main優先・昇順fallbackに統一した。
- 実装は`concernFocusSubjectForUpdate` / `firstConcernFocusSubject`とEvent subjectのsortで文書と一致させた。
- 複数subject Eventの選択と、profile変化後もactive Concernが維持されることをIntegration testで確認した。
- レビュー: docs/work/reviews/2026-12-16-issue-336.md
