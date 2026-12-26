---
created_at: 2026-12-27
status: done
type: change
plan: []
requirements: [FR-26, FR-27, FR-28, FR-68, FR-122, FR-131, AC-29, AC-39, AC-40]
requires: agent
---

# 437 Concern作成policyをseed種別の4分類へ整理する

## Background

現在のConcern作成policyは`independent` / `deepen` / `bridge` / `distant`の4種で、探索領域候補と保存済みWeb記事を同じcreateで併用する。2026-12-27の設計相談で、ユーザーはpolicyを「次のConcernをどのseedから作るか」の4分類に整理する方針を承認した。

- `deepen`：既存Concernを深める
- `memory`：Memoryを基にする
- `saved-article`：保存済みWeb Archiveから記事を選び、その中から気になることを選ぶ
- `exploration-domain`：ランダムな探索領域候補から作る

この方針では、`bridge`と`distant`は廃止する。1回のcreateで使うseedは1つだけとする。`deepen`だけがparent Concernを生成材料にし、ほかのpolicyはparent Concernをseedに使わない。

`memory`ではConversation Memoryだけでなく、Event Experience、Background Experience、Relationshipなどの情報も候補にできる。ユーザーが以前に話した予定・発言はConversation Memoryに含まれる。Scheduled Taskは実行責務の正本であり、必要なら補助情報として参照する。

`saved-article`の記事選択は実装側で決めてよい。記事を選べなかった場合は別のseedへfallbackせず、そのcreateではConcernを作成しない。

既存データとの互換性は不要である。既存のactive Concernはinactive化してよい。

## Dependencies

- Issue 436（done）

## Scope

- D2の要件・設計を、上記4 policyとseed排他の方針へ変更する。
- `deepen`だけがparent Concernを生成材料にすることを明記する。
- `memory`で参照できる情報の範囲を明記する。
- `saved-article`の記事選択、seedを選べなかった場合、snapshotの監査記録を記述する。
- 関連する設計文書、DD-04、Test Strategyの表記を更新する。
- 実装・テスト・マイグレーションはこのIssueの範囲外とし、後続のIssue 438へ渡す。

## Out of scope

- コード、テスト、DB migrationの変更。
- 既存のactive Concernをinactive化する実際の移行。
- `bridge` / `distant`相当の探索を別policyとして残すこと。
- 新しいseed種別（selfなど）の追加。
- 既存データの`direction`値の互換維持。

## Implementation notes

- このIssueはドキュメント変更のみを行う。
- 実装Issueでコードとテストを新しいpolicyへ移行するまで、コードは旧policy名のまま残る。
- D1にはpolicyの列挙がないため変更しない。一次ドキュメントの承認待ちはない。
- `saved-article`の記事検索は、explorationCandidatesとMemoryを検索語に使わない。記事が得られない場合はcreateしない。

## 差分

| 種別 | ID | 内容 | 文書 |
|---|---|---|---|
| MODIFIED | FR-26 | Concern policyの列挙を4分類へ変更する | `docs/D2/REQUIREMENTS.md` |
| MODIFIED | FR-27 | Concreteなfocusの条件を4分類に合わせる | `docs/D2/REQUIREMENTS.md` |
| MODIFIED | FR-28 | `distant`候補を`exploration-domain`候補へ変更する | `docs/D2/REQUIREMENTS.md` |
| MODIFIED | FR-68 | parentのないcreateはdeepenを選ばないこと、seed種別を明記する | `docs/D2/REQUIREMENTS.md` |
| MODIFIED | FR-122 | policyを4分類へ変更し、seed排他、deepenだけがparentを使うこと、previousCloseReasonの扱いを明記する | `docs/D2/REQUIREMENTS.md` |
| MODIFIED | FR-131 | saved-article policyの記事選択、記事なしのcreate中止、snapshot監査を明記する | `docs/D2/REQUIREMENTS.md` |
| MODIFIED | AC-29 | 前回bored時のdistant固定をやめ、deepenを避ける規則へ合わせる | `docs/D2/REQUIREMENTS.md` |
| MODIFIED | AC-39 | saved-articleで記事なし・検索失敗時にcreateしないことを確認する | `docs/D2/REQUIREMENTS.md` |
| ADDED | AC-40 | 4 policyの排他性、deepen以外でparentをseedにしないこと、共通Contextと選択したseed Contextだけを生成へ渡すことを確認する | `docs/D2/REQUIREMENTS.md` |
| MODIFIED | DD-04 | Concern作成のpolicy、Context、選択手順、記事seed、失敗時の詳細設計を4分類へ変更する | `docs/D2/detailed-design/concern-creation.md` |

## 影響範囲

検索した語：`independent`、`deepen`、`bridge`、`distant`、`explorationCandidates`、`seenArticle`、`saved-article`、`exploration-domain`、`seed`

| 場所 | 内容 | 対応 |
|---|---|---|
| `docs/D2/REQUIREMENTS.md` FR-26、FR-27、FR-28、FR-68、FR-122、FR-131、AC-29、AC-39、AC-40 | 旧policy名・4分類・seed排他 | 更新する |
| `docs/D2/REQUIREMENTS.md` 完了判定 | AC-40の追加 | 更新する |
| `docs/D2/detailed-design/concern-creation.md` | DD-04のContext、policy選択、生成、記事seed | 更新する |
| `docs/D2/design/system-implementation.md` | concern-formationの旧source記述、idle節の旧policy名 | 更新する |
| `docs/D2/AGENT_MOTIVATION_MODEL.md` | concern-formationの旧source記述 | 更新する |
| `docs/D2/ARCHITECTURE.md` | idle Eventごとに探索候補を渡す旧記述 | 更新する |
| `docs/D2/TEST_STRATEGY.md` | `distant`候補、AC-39の旧継続条件、policyの説明 | 更新する |
| `docs/D2/AGENT_EVENT_AND_EXPERIENCE_OVERVIEW.md` | concern-formation・deactivate後の旧source記述 | 更新する |
| `docs/D2/DOCUMENTATION_PLAN.md` | DD-04の説明 | 変更しない（Concern作成の詳細設計として維持） |
| `src/application/concern-create.ts` | 現行policy enumとarticle選択 | 変更しない（実装Issue） |
| `src/infrastructure/agent/concern-create-model.ts` | 現行policy prompt | 変更しない（実装Issue） |
| `tests/unit/concern-create.test.ts`ほか | 旧policyを前提とするテスト | 変更しない（実装Issue） |
| `docs/D1/PROJECT_OVERVIEW.md` | policy列挙なし | 変更しない |

## 上流への反映

| 文書 | 反映内容 | 状態 |
|---|---|---|
| `docs/D1/PROJECT_OVERVIEW.md` | policy列挙はなく、4分類の追加は既存のOV-06 / OV-11 / OV-17の範囲内 | 不要 |

## Acceptance criteria

- [x] AC-437-1: FR-122が`deepen` / `memory` / `saved-article` / `exploration-domain`の4 policy、1回のcreateで1 seed、deepenだけがparentを使うことを定める。
- [x] AC-437-2: FR-26、FR-27、FR-28、FR-68、FR-131、AC-29に`independent` / `bridge` / `distant`を現行policyとして扱う記述が残らない。
- [x] AC-437-3: DD-04が4 policyの選択、seedごとのContext、排他性、記事選定、失敗時の扱いを記述する。
- [x] AC-437-4: `memory`がConversation Memory、Event Experience、Background Experience、Relationshipを候補にできることを要件・設計に記録する。
- [x] AC-437-5: 関連設計とTest Strategyの旧policy名の記述が更新され、相対リンクとID参照が壊れない。
- [x] AC-437-6: コード・テスト・migrationを変更しない。実装は後続Issueへ分離されている。
- [x] AC-437-7: `trace_check`のERROR/WARNが増えていない。

## Tests

- ドキュメントのみのため、このIssueではテストを追加・変更しない。
- Issue 438で4 policyの選択、seed排他、deepenのparent要件、memoryのContext、saved-articleの記事なしcreate中止、exploration-domainの候補利用を確認する。

## 実装メモ

- ドキュメントのみを変更し、コード・テスト・migrationは変更していない。
- 実装はIssue 438へ分離した（status: created）。
- レビュー記録: `docs/work/reviews/2026-12-27-issue-437.md`
- 分析記録: `docs/work/analyze/2026-12-27-437-docs.md`
- 最終確認: `trace_check` ERROR 0 / WARN 0 / INFO 47（AC-40のテスト未参照は実装Issue 438で解消）、`git diff --check`成功、相対リンク有効。
- 最終spec-analyze docs: CRITICAL 0 / HIGH 0 / MEDIUM 0 / LOW 0。
