---
created_at: 2026-12-30
status: done
type: change
plan: []
requirements: [NFR-12]
requires: agent
---

# 440 Debug UI StateのRelationshipをperson_modelのaspect表示へ揃える

## Background

Debug UIのState画面では、Self / Stateパネルが`character`、`values`、`communicationStyle`、`boundaries`をfieldごとに表示し、それぞれの変化元Eventを添えている。一方Relationshipパネルは、内部ではSelfと同じ`person_model`を使っているにもかかわらず、`subjectId`と、aspectを連結して作った`description`だけを表示している。

このためRelationshipでは、どのaspectの情報か、どのaspectがどのEventを根拠にしたかが読み取りにくい。`description`は`describePersonModel()`でaspectを一つの文章へ変換した表示用の派生値であり、保存されたfieldではない。

ユーザーの設計判断:

- RelationshipもSelf側と同じように、person_modelのfield名と中身（summary）を分けて表示する。
- Relationshipの値を一つの`description`へまとめない。

## Dependencies

- なし

## Scope

- `docs/D2/DEBUG_UI.md`のState画面と関連するRelationship表示の記述を更新する。
- `state.relationships`のread modelを、subjectごとの`aspects`（aspect名、summary、aspectごとの根拠Event）を持つ形にする。
- State画面のRelationshipパネルを、subjectごとにaspectのfield名とsummaryを並べ、aspectごとの変化元Eventを表示する形にする。
- Self / Stateと同じ見た目のfield表示を共通のHTML helperで行う。
- Relationshipの`description`を、aspectごとの情報を失う一つの文章としてState画面に表示しない。
- 関連するテストを更新・追加する。

## Out of scope

- SelfのDB schema、person_modelのaspect、ReflectionやExperience Integrationの更新仕様。
- Agentへ渡すRelationshipの自然言語view（`describePersonModel()`の出力）の仕様。
- State以外のDebug UIページのRelationship表示の全面的な変更。
- MetricsのRelationship集計。
- Relationshipの更新機能や対話的操作。

## 差分

| 種別 | 内容 | 文書 |
|---|---|---|
| MODIFIED | State画面のRelationshipをsubjectId＋descriptionから、subjectごとのperson_model aspect field表示へ変更する | `docs/D2/DEBUG_UI.md` §6.5 |
| MODIFIED | Desire Selector入力のRelationship表示をdescriptionではなくaspect fieldとして記述する | `docs/D2/DEBUG_UI.md` §5.5 |
| MODIFIED | Stateのread API説明をaspectごとのevidence Event付きに更新する | `docs/D2/DEBUG_UI.md` §3.1 |
| MODIFIED | 実装済みState表示の説明にRelationship aspect表示を追加する | `docs/D2/DEBUG_UI.md` §9.2 |
| MODIFIED | Debug UI test方針へRelationship aspect表示の確認を追加する | `docs/D2/DEBUG_UI.md` §10 |
| MODIFIED | Relationshipのread model | `src/debug-ui/repository.ts` |
| MODIFIED | Relationshipパネルの表示 | `src/debug-ui/page.ts` |
| MODIFIED | Relationship overviewの読取り契約 | `tests/integration/debug-ui-repository.test.ts` |
| MODIFIED | State画面のRelationship表示テスト | `tests/unit/debug-ui.test.ts` |

## 影響範囲

検索した語：`Relationship`、`description`、`relationships`、`state.relationships`、`relationshipViews`、`selfProvenance`、`describePersonModel`、`person_model`、`personModelAspect`、`State`、`変化元Event`

| 場所 | 内容 | 対応 |
|---|---|---|
| `docs/D2/DEBUG_UI.md` §3.1 | Stateのread APIでRelationshipのevidenceEventIdsを追加した記述 | aspectごとの根拠Eventを返す形へ更新する |
| `docs/D2/DEBUG_UI.md` §5.5 | Desire Selector入力の`Relationship（description）` | Relationshipのaspect field表示へ更新する |
| `docs/D2/DEBUG_UI.md` §6.5 | StateのRelationship — subjectId、description | subjectごとのaspect fieldとaspect別の変化元Eventへ更新する |
| `docs/D2/DEBUG_UI.md` §9.2 | 実装済みState表示 | Relationship aspect表示を追記する |
| `docs/D2/DEBUG_UI.md` §10 | Debug UIのテスト方針 | aspect表示と根拠Eventの確認を追記する |
| `src/debug-ui/repository.ts` `relationshipViews` | aspectをdescriptionへ集約し、evidenceEventIdsを和集合にしている | `subjectId`、`version`、`aspects`（aspect、summary、更新時刻、出所、aspectごとのevidenceEventIds）へ変更する |
| `src/debug-ui/page.ts` `renderState` | Relationshipをsubject・description・変化元Eventの表で表示 | Selfと同じaspectごとのfield表示へ変更する |
| `src/debug-ui/page.ts` `selectorInputHtml` | snapshot.state.relationshipsのdescriptionを参照 | 新しいRelationshipのaspect表示へ合わせる |
| `src/infrastructure/tools/agent-context-tools.ts` | Agent向けRelationship Toolは`description`を返す | 変更しない。モデル向けviewの別契約 |
| `src/persistence/postgres-agent-context-tool-repository.ts` | Agent向けRelationship検索が`description`を作る | 変更しない。モデル向けviewの別契約 |
| `src/application/other-person-model.ts` | `describePersonModel()`はaspectを自然言語へ整形する | 変更しない。表示用の派生view |
| `tests/integration/debug-ui-repository.test.ts` | state.relationshipsのsubjectIdだけを確認している | aspectごとのsummary、根拠Event、説明の非表示を確認する |
| `tests/unit/debug-ui.test.ts` | State画面のRelationship表示テスト | relationshipのaspect fieldとaspect別根拠EventのHTMLを確認する |
| `tests/unit/debug-ui-usability.test.ts` | Debug UIの表示規則テスト | Relationshipを見ている箇所があれば更新する。なければ変更しない |
| `tests/integration/debug-ui-person-knowing-profile.test.ts` | PersonKnowingProfileのread model | 変更しない |
| `docs/D2/REQUIREMENTS.md` | FR-7のCurrent State、NFR-12のDebug UI観測 | 要件変更は不要 |

## 上流への反映

| 文書 | 反映内容 | 状態 |
|---|---|---|
| `docs/D1/PROJECT_OVERVIEW.md` | 変更なし。State画面の表示形式だけを変更する | 不要 |
| `docs/D2/DEBUG_UI.md` | 本IssueでStateのRelationship表示をaspect field表示へ変更する | 反映済み |
| `docs/D2/REQUIREMENTS.md` | NFR-12の範囲内の表示改善。要件文は変更しない | 不要 |
| `docs/D2/TEST_STRATEGY.md` | Debug UIのテスト対象にRelationship aspect表示を追加する | 反映済み |

## Implementation notes

- `state.relationships`は`subjectId`、`version`、`aspects`を持つリードモデルにする。
- `aspects`の各要素は`aspect`、`summary`、`updatedAt`、`sourceKind`、`sourceReflectionId`、`evidenceMemoryIds`、`evidenceEventIds`を持てる`person_model_aspects`の情報を、画面が必要とする範囲で含める。
- 各subjectに存在するaspectだけを表示し、`stance`を含む場合も固定4fieldへ切り捨てない。
- 表示はSelf / Stateの`kvHtml`と同じfield名・summary・根拠Eventの構造にそろえる。
- 人物モデルのモデル向け`description`は削除しない。State画面の正本表示と、Agentへ渡す自然言語viewを分離する。
- 表示は読み取り専用を維持し、新しい書込み経路を追加しない。

## Acceptance criteria

- [x] AC-440-1: `docs/D2/DEBUG_UI.md`のState画面のRelationshipが、subjectごとのperson_model aspect field表示へ更新されている。
- [x] AC-440-2: `state.relationships`の各要素がsubjectIdとaspectごとのsummary・根拠Eventを持ち、aspectの内容を一つのdescriptionへ潰しただけの表示になっていない。
- [x] AC-440-3: State画面でRelationshipのaspect名とsummaryがfieldごとに表示され、aspectごとの変化元Eventが表示される。
- [x] AC-440-4: aspectを持たないsubjectはRelationshipパネルに表示せず、Relationshipが1件もないときは「Relationship なし」と表示される。
- [x] AC-440-5: Self / StateとRelationshipが同じfield表示helperを使い、HTML escapeされる。
- [x] AC-440-6: モデル向けの`describePersonModel()`とAgent向けRelationship Toolのdescription契約は変更されない。
- [x] AC-440-7: 関連Unit / Integrationテストが成功し、`tsc --noEmit`と`trace_check`が問題なく、新しい文脈のレビューでCRITICAL / HIGHがない。
- [x] AC-440-8: `spec-analyze change`でCRITICAL / HIGHの指摘がない。

## Tests

- NFR-12: Debug UI repositoryがRelationshipのsubjectId、version、aspect名、summary、aspectごとのevidenceEventIdsを返す。
- NFR-12: State画面がRelationshipのaspect名とsummaryをfieldごとに表示し、aspectごとの変化元Eventを表示する。
- NFR-12: RelationshipのdescriptionをState画面の主表示として使わない。
- NFR-12: 複数subject・複数aspect・根拠EventなしのRelationshipでも表示が崩れない。
- NFR-12: Selfの既存field表示とprovenance表示が変わらない。
- NFR-12: モデル向け`describePersonModel()`の出力が変わらない。

### 完了記録

- `state.relationships`を`subjectId`、`version`、`aspects`へ変更し、aspectごとの`evidenceEventIds`を保持するread modelにした。
- `personModelFieldHtml`をSelf / StateとRelationshipで共有し、`relationshipFieldsHtml`でsubjectごとのaspect fieldを表示する。`stance`など存在するaspectをすべて表示対象にした。
- State画面はaspectを一つの`description`へ結合して表示しない。Event詳細のDesire Selector入力は保存済みAgent Core入力の`otherPersonModels`のaspectを表示するよう合わせた。
- aspectを持たないsubjectはRelationship read modelへ出さず、0件時の「Relationship なし」は既存の空状態表示を使う。
- モデル向け`describePersonModel()`とAgent向けRelationship Toolのdescription契約は変更していない。
- 主なテスト: `tests/unit/debug-ui.test.ts`（aspect別field表示、aspect別根拠Event、Self共通helper）、`tests/integration/debug-ui-repository.test.ts`（version・aspects・aspect別evidence・description不在・aspectless subject除外）。
- レビュー記録: `docs/work/reviews/2026-12-30-issue-440.md`
- 分析記録: `docs/work/analyze/2026-12-30-440-change.md`
- 検証: Unit + Contract 73ファイル / 534テスト、System 15ファイル / 91テスト、Integration 21ファイル / 173テスト成功。最終fixture追加後のdebug-ui-repository 8件も再実行して成功。`tsc --noEmit`成功、`trace_check` ERROR 0 / WARN 0 / INFO 46、`git diff --check`成功。
- 最終spec-analyze change: CRITICAL 0 / HIGH 0 / MEDIUM 0 / LOW 0。最終レビュー: 残るCRITICAL/HIGH/MEDIUMなし。
