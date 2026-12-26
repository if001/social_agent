---
created_at: 2026-12-26
status: done
type: change
plan: []
requirements: [FR-121, FR-122, FR-27, FR-28, FR-68, FR-97, FR-131]
requires: agent
---

# 436 Concern作成のtopic選択を要件と詳細設計へそろえる

## Background

現行の`ConcernLifecycle.create`は、active 0のときにContextを読み、`selectPolicy`と`generateWithPolicy`の2回のLLMでpolicyとfocusを決める。実装には次がある。

- policy選択の優先順位は`concern-create-model.ts`のpromptにある。
- Context LoaderはSelf、otherPersonModels、PersonKnowingProfile、最近のExperience、currentDesire、EmotionEpisode、Memory、selfChange、substrate、parent Details、explorationCandidatesを集める。
- 保存済みWeb Archiveの記事を、policyに応じて任意のseedとして使い、snapshotを`concern_web_evidence`へ保存する。
- policyごとのfocus生成、profileの重み付け、候補数、失敗時の振る舞いも実装にある。

要件・設計には、このうち一部しか書かれていない。

- FR-122の「決定論はemergencyのみ」は、全createが`selectPolicy`をLLMで呼ぶ実装と一致していない。
- policy選択の優先順位、Contextの取得元と上限、見出し記事の扱いは詳細設計になっていない。
- 保存済みWeb記事は、実装とテストにあるが要件・設計に記載がない。

ユーザーは2026-12-26に、現行実装へ要件・設計を合わせ、残すべき内容を新しい詳細設計として残すよう指示した。

## Dependencies

- なし

## Scope

- FR-122の緊急createに関する記述を実装に合わせる。
- 保存済みWeb記事のseedを要件FR-131として追加する。
- Concern作成の現行実装を`docs/D2/detailed-design/concern-creation.md`（DD-04）として新設する。
- DD-04へ次を記録する。
  - Contextの取得元、件数上限、目的
  - policy選択の優先順位
  - policyごとのfocus生成
  - PersonKnowingProfileの重みとsubject選択
  - explorationCandidatesの供給
  - 保存済みWeb記事の選び方とsnapshot保存
  - 入力・出力の検証、失敗時、transaction
- 関連する設計文書とTest Strategyの参照を更新する。
- FR-131の既存テスト名を更新し、Test Strategyに対応表を追加する。

## Out of scope

- D1の変更。
- 現在のConcern作成の振る舞いの変更。
- 新しいpolicy、感情、探索領域の追加。
- Web Archive providerの実装変更。
- 生成promptの大規模な書き直し。

## Implementation notes

- 実装の正は`concern-create.ts`、`concern-create-model.ts`、`postgres-concern-creation.ts`と既存テストとする。
- 要件・設計は現行実装を説明するものとし、新しい振る舞いを追加しない。
- D1にはこの詳細度の記述がないため、D1は変更しない。一次ドキュメントの承認待ちはない。
- 既存テストの変更は、テスト名へFR-131を追加するだけとする。

## 差分

| 種別 | ID | 内容 | 文書 |
|---|---|---|---|
| MODIFIED | FR-122 | emergency限定の決定論という記述を除き、全createで2回のLLMを呼ぶこと、parentがない場合はindependentであることを明記する | `docs/D2/REQUIREMENTS.md` |
| ADDED | FR-131 | Concern作成は保存済みWeb Archiveの記事を任意のseedにでき、使ったsnapshotを保存し、記事がなくても作成を続ける | `docs/D2/REQUIREMENTS.md` |
| ADDED | AC-39 | FR-131の、記事seedの受け渡し、snapshot保存、記事なしの継続をUnit / Integrationで確認する | `docs/D2/REQUIREMENTS.md` |
| ADDED | DD-04 | Concern作成のContext、policy選択、focus生成、profile重み、探索候補、記事seed、保存 | `docs/D2/detailed-design/concern-creation.md` |

## 影響範囲

検索した語：`selectPolicy`、`generateWithPolicy`、`explorationCandidates`、`explorationCandidateDetails`、`concernFocusContext`、`recentExperiences`、`seenArticle`、`concern_web_evidence`、`決定論はemergencyのみ`

| 場所 | 内容 | 対応 |
|---|---|---|
| `docs/D2/REQUIREMENTS.md` FR-122 | emergency限定の決定論、policy選択の説明 | 更新する |
| `docs/D2/REQUIREMENTS.md` | 保存済みWeb記事seedの要件 | FR-131とAC-39を追加する |
| `docs/D2/detailed-design/concern-creation.md` | Concern作成の詳細設計 | 新設する |
| `docs/D2/DOCUMENTATION_PLAN.md` | 詳細設計一覧 | DD-04を追加する |
| `docs/D2/TEST_STRATEGY.md` | FR-121、FR-122、FR-131のテスト対応 | 実テストへ合わせ、FR-131を追加する |
| `docs/D2/AGENT_MOTIVATION_MODEL.md` | Concern lifecycleの要約 | DD-04への参照を追加する |
| `docs/D2/design/system-implementation.md` | concern-formationの入力説明 | DD-04への参照を追加する |
| `docs/D2/design/emotion-motivation/motivation.md` | Concern作成のpolicy・Context説明 | DD-04への参照を追加する |
| `tests/unit/concern-create.test.ts` | 保存済み記事のテスト名 | FR-131を追加する |
| `tests/integration/concern-create.test.ts` | 記事snapshot保存のテスト名 | FR-131を追加する |
| `src/application/concern-create.ts` | Concern作成の実装 | 変更しない（内容をDD-04へ記録） |
| `src/infrastructure/agent/concern-create-model.ts` | policy選択prompt | 変更しない（内容をDD-04へ記録） |
| `src/infrastructure/persistence/postgres-concern-creation.ts` | Context Loaderと保存 | 変更しない（内容をDD-04へ記録） |

## 上流への反映

| 文書 | 反映内容 | 状態 |
|---|---|---|
| `docs/D1/PROJECT_OVERVIEW.md` | 変更なし。OV-06とOV-11は方針レベルの記述で、今回追加する詳細と矛盾しない | 不要 |

## Acceptance criteria

- [x] AC-436-1: FR-122が、parentなしのindependent選択と、全createで2回のLLMを呼ぶ現行実装に一致する。
- [x] AC-436-2: FR-131とAC-39が、保存済みWeb記事seed、snapshot保存、記事なし・検索失敗時の継続を定める。
- [x] AC-436-3: DD-04が、Context取得、policy選択、focus生成、profile、exploration候補、記事seed、検証、失敗、保存を記述する。
- [x] AC-436-4: DD-04がドキュメント一覧へ登録され、関連設計とTest Strategyから参照される。
- [x] AC-436-5: FR-121、FR-122、FR-131のTest Strategy対応が実在するテストと一致し、`trace_check`のERROR/WARNが増えない。
- [x] AC-436-6: 差分と上流への反映が完了し、変更は文書とテスト名に限定される。

## Tests

- FR-121: active 0前提、one-active、派生Activityの保存。
- FR-122: policy選択→focus生成の2回呼び出し、4 policy、policyとfocusの非連動。
- FR-131: 保存済み記事の受け渡し、snapshotの記録、記事がない場合の継続、deepenでは記事を使わないこと。

## 実装メモ

- DD-04（`docs/D2/detailed-design/concern-creation.md`）を新設し、Context、policy選択、focus生成、profile、探索候補、記事seed、検証、失敗、保存を記録した。
- FR-122を現行実装へ合わせ、FR-131とAC-39を追加した。FR-131は追加由来とし、記事snapshotは作成seedの出所監査記録として扱う。
- Test StrategyのFR-121、FR-122、FR-131、AC-39の対応を実テストへ合わせ、既存の記事テスト名へFR-131 / AC-39を付与した。
- `trace_check` INFOはFR-131の追加由来により1件増えた（45→46）。ERROR / WARNは0。
- レビュー記録: `docs/work/reviews/2026-12-26-issue-436.md`
- 分析記録: `docs/work/analyze/2026-12-26-436-change.md`
- 検証: unit 23テスト、integration 5テスト成功。最終spec-analyze change: CRITICAL 0 / HIGH 0 / MEDIUM 0 / LOW 0。最終レビュー: 残るCRITICAL/HIGH/MEDIUMなし。
