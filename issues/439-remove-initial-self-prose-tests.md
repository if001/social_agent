---
created_at: 2026-12-27
status: done
type: change
plan: []
requirements: []
requires: agent
---

# 439 configの文章を固定するテストを削る

## Background

`config/initial-self/aka.yaml`の文章を変更したところ、`tests/unit/tachikoma-persona.test.ts`の文字列断言が失敗した。コードの不具合ではなく、設定ファイルの表現が変わったことだけが原因である。

このテストは、実際の`config/initial-self`と`config/personas`を読み込み、特定の語句が含まれることを確認している。設定ファイルは変更できる運用であり、文章を固定するテストは設計上意味を持たない。また、`tests/system/self-drive-autonomy.test.ts`も実configの文章をpromptに含むことを断言している。

## Dependencies

- なし

## Scope

- `tests/unit/tachikoma-persona.test.ts`から設定文章を固定するテストを削除する。
- 設定の構造・schema・必須aspect・legacy field不在など、設定変更に耐える不変条件テストだけを残す。
- 必要ならテストファイル名を実態に合わせて`initial-self-invariants.test.ts`へ変更する。
- `tests/system/self-drive-autonomy.test.ts`から実configの文章に依存する断言を削除する。
- schemaの検証は`tests/unit/config-lifecycle.test.ts`の既存テストとfixtureを使う形を維持する。

## Out of scope

- 実装コードの変更。
- `config/initial-self`や`config/personas`の内容変更。
- configのschema・必須性・読み込み仕様の変更。
- 一般的なconfig値のスキーマテストの削除。

## Implementation notes

- configの文章はユーザーが変更できる前提とする。
- テスト用fixtureの文言は固定してよいが、本番configの文章を期待値にしない。
- OV-01、OV-02、OV-05などの挙動を確かめる必要がある場合は、本番configの文章ではなく、test fixtureを使って確認する。
- D1/D2の要件・設計は変更しない。

## 影響範囲

検索した語：`config/initial-self`、`config/personas`、`loadInitialSelfFile`、`loadPersonaFile`、`経験と他者への配慮`、`自分の考えを曲げたくない`

| 場所 | 内容 | 対応 |
|---|---|---|
| `tests/unit/tachikoma-persona.test.ts` | 実configの文章を含むことを断言するテスト群 | 文章断言を削除し、構造不変条件だけ残す |
| `tests/system/self-drive-autonomy.test.ts` | 実configのcharacter/valuesの文章をpromptに含むことを断言 | 文章断言を削除 |
| `tests/unit/config-lifecycle.test.ts` | Initial Selfの読み込みと構造検証 | 維持する |
| `tests/integration/reset-runtime.test.ts` | 実configを初期化に使うが文章は断言しない | 変更しない |
| `config/initial-self/*.yaml`、`config/personas/*.yaml` | 設定本文 | 変更しない |
| `docs/D2/TEST_STRATEGY.md` | このテストファイルへの直接の対応表記なし | 変更しない |

## 上流への反映

| 文書 | 反映内容 | 状態 |
|---|---|---|
| `docs/D1/PROJECT_OVERVIEW.md` | 変更なし | 不要 |

## Acceptance criteria

- [x] AC-439-1: `tachikoma-persona.test.ts`から実configの文章を固定する断言がなくなる。
- [x] AC-439-2: 実configの文章を変更しても、構造・schemaの不変条件テストは意図どおり残り、文章変更だけでは失敗しない。
- [x] AC-439-3: `tests/system/self-drive-autonomy.test.ts`が実configの文章を期待値にしない。
- [x] AC-439-4: configの読み込み・schemaの検証は引き続き`config-lifecycle.test.ts`などで担保される。
- [x] AC-439-5: 実装コード・正の文書・設定本文を変更しない。
- [x] AC-439-6: `trace_check`のERROR/WARNが増えず、変更後の全testが成功する。

## Tests

- 実configの文章を変更しても構造テストが通ること。
- Initial Selfの必須aspect、legacy field不在、personaとの重複禁止の不変条件が検証されること。
- system testがconfig文章の一致ではなく、自発的なTool探索とActionの挙動を検証すること。

## 実装メモ

- `tests/unit/tachikoma-persona.test.ts`を削除し、設定の文章を断言するテストを除去した。
- 代わりに`tests/unit/initial-self-invariants.test.ts`を追加し、必須aspectの非空、未知participantのcharacter-only、既知participantの存在、legacy Mood不在、persona固定ruleとself narrativeの行単位重複禁止だけを検証する。
- `tests/system/self-drive-autonomy.test.ts`から実configの文章をpromptに含むことの断言を削除し、非空のcurrentSelfを使った自律Actionの挙動だけを確認する。
- 実装コード、正の文書、設定本文は変更していない。
- レビュー記録: `docs/work/reviews/2026-12-27-issue-439.md`
- 分析記録: `docs/work/analyze/2026-12-27-439-change.md`
- 検証: Unit + Contract 73ファイル / 532テスト、System 15ファイル / 91テスト成功（関連testは24+1）、`tsc --noEmit`成功、`trace_check` ERROR 0 / WARN 0 / INFO 46、`git diff --check`成功。
- 最終spec-analyze change: CRITICAL 0 / HIGH 0 / MEDIUM 0 / LOW 0。最終レビュー: 残るCRITICAL/HIGH/MEDIUMなし。
