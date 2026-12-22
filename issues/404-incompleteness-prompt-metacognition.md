---
created_at: 2026-12-21
status: done
type: change
plan: []
requirements: [FR-9, FR-90, FR-97]
requires: agent
---

# 404 不完全さ・誤認と既存Toolによるメタ認知をprompt/skillへ反映する

起点: [不完全さ・曖昧さを低減する感情・自律サイクル](../docs/work/notes/2026-12-21-incompleteness-autonomy-emotion-cycle.md)

## Background

Memory・person_model・RelationshipなどはAgentの現在の事実モデルであり、現在のEvent・Tool結果とずれることがある。誤認・誤解に基づくネガティブ感情は許容し、後続のEventで再評価する必要がある。また、メタ認知のための追加観測は導入せず、既存の`self_get`、`self_change_search`、`substrate_get`、`relationship_search`、`event_search`などの使い分けを整理する。

## Dependencies

Issue 403の関連Memory想起・Event/モデルずれの経路に依存する。

## Scope

- Agent Core promptで、Memory・派生モデルが現在の事実モデルであり、誤り・古さを持ち得ることを明記する。
- 現在のEventとモデルのずれを、確認・質問・保留・Reflectionへつなげる判断を明記する。
- 誤認・誤解に基づく感情を許容し、事実主張と感情appraisalを分ける。
- メタ認知は追加観測ではなく既存Toolの目的別使い分けとしてprompt/skillへ整理する。
- 必要なら既存skillの追加・更新または新しいメタ認知skillを追加する。
- 要件・設計・testを更新する。

## Out of scope

- 生のプロセス・Memory内部・実行環境の取得。
- 新しいメタ認知観測Tool。
- confidenceによる真実度管理。

## Implementation notes

- prompt長上限とcontext budgetを守る。
- 既存Toolの使い分けは、現在の自己・価値・境界、過去の自己変化、能力・制約、Relationship、Event、Memory、Concernの順に明確化する。
- 誤認を行動の正当化に使わない。強い感情があっても安全・境界・事実主張の制約は維持する。
- 不確かさは現在のappraisal、長期の未解消はConcern、自己・関係の変化はReflection/SelfChangeで扱う。

## Acceptance criteria

- [x] AC-1: prompt/skillがMemory・派生モデルの不完全さと現在Eventとの照合を説明する。
- [x] AC-2: 現在Eventとモデルのずれから検証・保留・再評価へ進む手順がある。
- [x] AC-3: 誤認・誤解に基づく感情を許容し、事実主張・Actionの制約を分けている。
- [x] AC-4: 既存メタ認知Toolの使い分けがprompt/skillに整理されている。
- [x] AC-5: prompt長・関連test・要件・設計が更新される。

## Tests

- FR-9: 誤認に基づく感情と後続Eventでの再評価がprompt契約に含まれる。
- FR-90: 現在Eventとモデルのずれを検討する手順がprompt/skillに含まれる。

## 実装メモ

- Agent Core promptへMemory・person_model・Relationshipの不完全さ、現在Eventとの照合、真偽の自動確定を行わないことを追加した。
- 誤認・誤解に基づく感情を許容し、事実主張と感情評価を分けることを明記した。
- 既存のメタ認知Toolを自己・自己変化・能力制約・Relationship・Event・Memory・Concernの順に整理した。
- `skills/response/SKILL.md`に現在の事実モデルとメタ認知Toolの使い分けを追加した。
- prompt長は4,500文字以内を維持した。
- 要件FR-9とARCHITECTUREを更新した。
- 関連test: `tests/unit/agent-core-procedure.test.ts`、`tests/unit/desire-selector-prompt.test.ts`。
