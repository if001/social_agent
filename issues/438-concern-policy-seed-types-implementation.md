---
created_at: 2026-12-27
status: created
type: change
plan: []
requirements: [FR-26, FR-27, FR-28, FR-68, FR-122, FR-131, AC-29, AC-40]
requires: agent
---

# 438 Concern作成の4 seed policyを実装する

## Background

Issue 437で、Concern作成policyを次の4分類へ整理した。

- `deepen`：既存Concernを深める
- `memory`：Memoryを基にする
- `saved-article`：保存済みWeb Archiveの記事から作る
- `exploration-domain`：探索領域カタログから作る

このIssueは、Issue 437の設計をコードとテストへ反映する。1回のcreateで使うseedは1つだけで、`deepen`だけがparent Concernをseedに使う。

## Dependencies

- Issue 437（done。要件・設計の変更）
- Issue 436（done。詳細設計DD-04の作成）

## Scope

- `CreationPolicy`を`deepen` / `memory` / `saved-article` / `exploration-domain`へ変更する。
- policy選択prompt・生成prompt・model入力・Context LoaderをIssue 437のDD-04へ合わせる。
- `deepen`だけがparent ConcernとparentDetailsを生成Contextへ渡す。
- 共通Contextと、選択したpolicyのseed Contextだけを`generateWithPolicy`へ渡し、他のseed Contextは渡さない。
- `memory`ではConversation Memory、Event Experience、Background Experience、Relationshipを候補にできる。
- `saved-article`では保存済み記事だけを選び、explorationCandidatesとMemoryを検索語に使わない。記事を選べない場合はcreateしない。
- `exploration-domain`ではランダムな最大8件の探索候補だけを使う。
- 既存active Concernの扱いは、必要ならinactive化するmigrationを追加する。互換性は残さない。
- 関連するunit / integration / evaluation testを更新する。
- Test Strategyのpolicy・受け入れ条件の対応を更新する。

## Out of scope

- 新しいseed種別や新しい感情の追加。
- 既存の`bridge` / `distant` policyの互換維持。
- Web Archive providerの大規模な変更。
- D1の変更。

## Implementation notes

- 正本はIssue 437のFR-26、FR-27、FR-28、FR-68、FR-122、FR-131、AC-29、AC-40とDD-04。
- 旧policy名は新規writeへ使わず、必要なら旧Activityは履歴としてそのまま読む。
- `saved-article`で記事なし・検索失敗は、別seedへfallbackせずactive 0のままにする。
- 実装時に決めた詳細はIssueの実装メモと設計文書へ反映する。

## 上流への反映

| 文書 | 反映内容 | 状態 |
|---|---|---|
| `docs/D1/PROJECT_OVERVIEW.md` | 変更なし | 不要 |

## Acceptance criteria

- [ ] AC-438-1: `CreationPolicy`が4分類になり、旧`independent` / `bridge` / `distant`を新規createが選ばない。
- [ ] AC-438-2: `deepen`だけがparent Concernを生成材料にし、ほかのpolicyはparent Concernをseedにしない。
- [ ] AC-438-3: `memory`がConversation Memory、Event Experience、Background Experience、Relationshipを候補にできる。
- [ ] AC-438-4: `saved-article`が保存済み記事だけを候補にし、explorationCandidatesとMemoryを検索語に使わず、記事なし・失敗時にcreateしない。
- [ ] AC-438-5: `exploration-domain`がランダムな最大8件の探索候補だけを使う。
- [ ] AC-438-6: 1回のcreateで共通Contextと選択されたseed Contextだけが`generateWithPolicy`へ渡され、他のseed Contextは渡されない。
- [ ] AC-438-7: 既存active Concernに対する移行と、旧policy名を含むテスト・fixtureの更新が完了する。
- [ ] AC-438-8: `trace_check`のERROR/WARNが増えず、`spec-analyze change`でCRITICAL/HIGHがない。

## Tests

- FR-122: 4 policyの選択、1 seed制約、policyとfocusの非連動。
- FR-131: 保存済み記事の選択、explorationCandidatesとMemoryを検索語にしないこと、記事なしでcreateしないこと。
- FR-28: explorationCandidatesのランダム最大8件と上限制御。
- FR-68: parentなしのcreateがdeepenを選ばないこと。
- AC-40: policyごとのseed Context排他とdeepenのparent要件。
