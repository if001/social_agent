---
created_at: 2026-11-28
status: done
type: fix
plan: []
requirements: [FR-116, NFR-11, NFR-12]
ui: []
requires: agent
---

# 116 Debug UIを最小化後のRuntime契約へ整合させる

起点：#115で削除した永続fieldをDebug UIのrepository queryと表示テンプレートが参照していること。

## Background

Debug UIは観測専用read modelであり、削除済みの列を読んだり、旧fieldを文字列置換で隠したりしてはならない。#115後も`scheduled_tasks.reason / destination`、`concern_activities.reason`、`memory_mutations.intent`、`state_changes.reason`をSQL queryが参照し、ページ本体には`importance`と`derivationReason`を後処理で消す暫定実装が残る。

## Dependencies

- #115 done

## Scope

- Debug repositoryのqueryとread modelから、#115で削除した列の参照を除去する。
- Event起動理由、autonomous schedule理由、Observation Gate / Conversation Goalの理由、失敗理由など、現行契約で意味を持つ`reason`は維持する。
- テンプレート内の`replaceAll`による旧field隠蔽を削除し、最終HTMLだけでなくソースも現行契約を参照する形へ直す。
- 新しいschemaでDebug UIのoverview / event detailが取得・描画できることをテストする。

## Out of scope

- Debug UIの情報設計・画面構成の変更。
- Runtime schemaや#115で決定したfield削除方針の変更。

## Implementation notes

- Debug UIはrepository層を経由して読む。通常read queryはDrizzle ORMへ寄せ、PostgreSQL固有SQLが必要な既存read queryの構造変更はこのIssueでは行わない。
- `reason`という名前だけで一律削除しない。正本から削除済みかをschemaと照合して判断する。

## Acceptance criteria

- [x] AC-116-1：Debug repositoryが削除済みの`scheduled_tasks.reason / destination`、`concern_activities.reason`、`memory_mutations.intent`、`state_changes.reason`をquery・read modelで参照しない。
- [x] AC-116-2：Debug page sourceと生成HTMLの双方が、削除済みのMemory importanceおよびConcern derivationReasonを参照・後処理で隠蔽しない。
- [x] AC-116-3：現行Drizzle schemaを適用したtest DBでoverview / Event detail readが成功し、NFR-12の観測表示を維持する。
- [x] AC-116-4：NFR-11 / NFR-12に反する独自の書込み・DDL・旧互換readerを追加しない。

## Tests

- FR-116：削除済み監査説明fieldをDebug UIのrepositoryとpageが参照しない。
- NFR-11：test DBの現行ledgerでDebug repository queryが成功する。
- NFR-12：overviewとEvent detailに、現行のEvent理由・失敗理由・Concern根拠が表示される。

## 影響範囲

検索した語：`scheduled_tasks.reason`、`destination`、`concern_activities.reason`、`memory_mutations.intent`、`state_changes.reason`、`m.importance`、`derivationReason`。

| 場所 | 内容 | 対応 |
|---|---|---|
| `src/debug-ui/repository.ts` | Debug read query | 更新する |
| `src/debug-ui/page.ts` | browser-side view | 更新する |
| `src/debug-ui/concern-reevaluation-view.ts` | Concern再検討表示 | schema照合の上で更新する |
| `tests/unit/debug-ui.test.ts` | page contract | 更新する |
| Debug repository integration test | 現行schema query | 追加または更新する |
| `docs/D2/REQUIREMENTS.md` | FR-116 / NFR-11 / NFR-12 | 更新しない。既存要件に適合させる修正のため |

## 上流への反映

| 文書 | 反映内容 | 状態 |
|---|---|---|
| `docs/D2/REQUIREMENTS.md` | 既存FR-116、NFR-11、NFR-12への実装整合 | 不要 |

## 実施結果

- `src/debug-ui/repository.ts` から削除済みのTask / Concern Activity / Memory Mutation / State Change列を除去した。
- `src/debug-ui/page.ts` は旧fieldを後処理で隠すのではなく、初めから現行fieldだけを描画する。
- `tests/integration/debug-ui-repository.test.ts` を追加し、マイグレーション済みtest DBでoverviewとEvent traceのreadを確認した。
- 検証：`pnpm typecheck`、`pnpm lint`、`tests/unit/debug-ui.test.ts`、`tests/integration/debug-ui-repository.test.ts`。
