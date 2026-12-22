---
created_at: 2026-12-21
status: done
type: change
plan: []
requirements: [FR-9, FR-90, FR-97]
requires: agent
---

# 403 通常想起に関連Memoryと古い版を含め、現在Eventとのずれを扱う

起点: [不完全さ・曖昧さを低減する感情・自律サイクル](../docs/work/notes/2026-12-21-incompleteness-autonomy-emotion-cycle.md)

## Background

通常のMemory想起は現在の上位候補だけを返し、同じsubject・topicの古い版や別内容のMemoryが同時に見えない。また、現在のEventとMemory・派生モデルが食い違う場合でも、そのずれを現在のappraisalの入口として明示する経路が弱い。方針は、通常想起で関連候補を上限付きで自動提示し、現在のEventとモデルのずれをappraisalの入口にすること。

## Dependencies

Issue 401のMemory履歴、Issue 402のperson_model来歴に依存する。

## Scope

- 通常のMemory想起に、同じsubject・topicの関連候補と古い版を上限付きで含める。
- 関連候補は現在のMemoryと区別し、occurredAt / createdAt / provenance / versionを内部で保持する。
- 通常のMemory検索結果の順位・上限・context budgetを壊さない。
- `memory_search` / `retrieval_search` / `event_search`で追加確認できる経路を維持する。
- 現在のEventと現在のMemory・派生モデルのずれをappraisalの入力として扱うための入力/出力とRuntimeの経路を整える。
- 矛盾の真偽を自動判定しない。関連候補の自動想起は上限付きで行う。
- 要件・設計・testを更新する。

## Out of scope

- 矛盾の自動真理判定、矛盾フラグの永続化。
- 無制限のMemory履歴・派生モデル履歴のprompt投入。
- メタ認知Toolの新設（Issue 404）。

## Implementation notes

- 自動提示は通常想起の拡張として行い、DeepAgentのcontext budgetを超えない。
- 関連候補は現在のEventと時刻を比較できる形にする。confidenceは使わない。
- 現在のEventとモデルのずれは、既存のEmotionAppraisal / Desire / Concern Review / Reflectionへ接続する。
- 派生モデルの過去版は、通常promptではなく必要なTool・Reflection・監査で参照できるようにする。

## Acceptance criteria

- [x] AC-1: 通常想起で関連する古いMemoryが上限付きで提示される。
- [x] AC-2: 通常のMemory検索の現在上位候補が壊れない。
- [x] AC-3: 現在のEventとモデルのずれがappraisalの入力として扱われる。
- [x] AC-4: 矛盾の真偽を自動判定しない。
- [x] AC-5: context budget、unit/integration test、要件・設計が更新される。

## Tests

- FR-90: 同じsubjectの現在Memoryと古いMemoryが同時に提示される。
- FR-9: 現在Eventとモデルのずれに基づくappraisalが生成される。

## 実装メモ

- 通常のRetrievalに`includeHistory`と`historyLimit`を追加し、現在上位Memoryの直前versionを上限付きで併記するようにした。
- `RetrievedItem`と`Memory`に任意のversion / changedAt / historicalを持たせ、現在Memoryと旧版を区別した。
- loader、`memory_search`、`retrieval_search`、Desire Selectorへ履歴を渡し、ToolのmodelViewでは旧版を明示した。
- ContextBuilderは現在上位5件を維持し、budgetに余裕がある範囲で履歴を追加する。本番budgetのmaxMemoriesを7へ広げ、maxTokensは4,500のまま維持した。
- 現在Eventとモデルのずれを真偽判定せず感情評価へ渡すruntime constraintを追加した。
- 要件FR-9 / FR-97とARCHITECTUREを更新した。
- Store tests: `tests/unit/retrieval-service.test.ts`, `tests/unit/memory-context.test.ts`, `tests/unit/desire-selector-prompt.test.ts`, `tests/integration/background-experience.test.ts`, `tests/integration/persistence.test.ts`。
