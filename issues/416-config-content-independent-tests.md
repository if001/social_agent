---
created_at: 2026-12-23
status: done
type: fix
plan: []
requirements: [FR-6, FR-7]
requires: agent
---

# 416 Initial Selfのconfig内容に依存するUnit testをテスト専用fixtureへ分離する

## Background

`tests/unit/config-lifecycle.test.ts`の「FR-6, FR-7: validates the committed Initial Self files」は、`config/initial-self/`の現在のattention値やpersona本文を期待値として固定している。そのため、設定値を変更すると、機能とは関係なくUnit testが失敗する。

実際に、commit `88a763b4`でshiroの`attention.concern`が`0.35`から`0.2`へ変更された後も、テストの期待値`0.35`が残り、Issue 415の検証でUnit testが1件失敗した。設定値は変更できるため、テストは設定内容を前提にしない。

## Dependencies

なし。

## Scope

- `tests/unit/config-lifecycle.test.ts`のInitial Selfテストを、テスト専用のYAML fixtureで読み込み結果を確認する形へ変更する。
- `config/initial-self/*.yaml`については、すべてのファイルが`loadInitialSelfFile`で読み込めることだけを確認する。attention値、persona本文、ファイル数、agent IDなどの現在の設定内容を期待値にしない。
- 設定ファイルと製品コードは変更しない。

## Out of scope

- `config/initial-self/`の値の変更。
- personaやBackground Experienceなど、別のテストが現在の設定内容を要件として確認している箇所の見直し。

## 実装メモ

- テスト専用YAMLでは、attentionの各値、substrate、self person modelを固定値として指定し、`loadInitialSelfFile`が値を保持することを確認する。
- 実configの確認は、`config/initial-self/`の`.yaml`を列挙してすべて読み込むだけにする。設定を追加・変更しても、スキーマ上妥当なら成功する。
- テスト名では引き続きFR-6、FR-7を参照する。
- コミット済みYAMLの確認は、ディレクトリ内の`.yaml`を列挙し、全件が`loadInitialSelfFile`でスキーマ検証を通ることを確認する形にした。
- レビュー記録: `docs/work/reviews/2026-12-23-issue-416.md`

## Acceptance criteria

- [x] AC-416-1: config-lifecycle testは、コミット済みInitial Selfのattention値や本文を固定値として期待しない。
- [x] AC-416-2: テスト専用YAML fixtureで、attention、substrate、self person modelの指定値を`loadInitialSelfFile`が保持することを確認する。
- [x] AC-416-3: `config/initial-self/`の全YAMLが読み込めることを、個別の値に依存せず確認する。
- [x] AC-416-4: `config/initial-self/`と製品コードを変更せず、Unit test全体が成功する。

## Tests

- FR-6, FR-7: `tests/unit/config-lifecycle.test.ts`のテスト専用fixtureによる読み込み確認。
- FR-6, FR-7: 同ファイルで全コミット済みInitial Self YAMLの読み込み確認。
