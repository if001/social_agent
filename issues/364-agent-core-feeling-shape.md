---
created_at: 2026-12-18
status: done
type: fix
plan: []
requirements: [FR-9]
requires: agent
---

# 364 Agent Core FeelingのJSON形状をpromptとrepairで明示する

## Background

Agent Coreの構造化出力で`feeling`の配列要素が`emotion`を持たず、`agent_core.structured_output_invalid`が発生した。出力field名は`feeling`で正しいが、promptとrepair messageが配列要素の形を明示していなかった。

## Scope

- Agent Core promptへfeelingの配列要素形状を明記する。
- 構造化出力schemaの説明とrepair messageへ同じ形状を明記する。
- testを更新する。

## Out of scope

- `feeling`のfield名変更。
- schemaの寛容化。
- RuntimeのMood処理変更。

## Acceptance criteria

- [x] AC-1: promptに`emotion`と`intensity`の必須形状が明記される。
- [x] AC-2: repair messageにも同じ形状が明記される。
- [x] AC-3: testが通る。

## Tests

- FR-9: Agent Core prompt test。


## 実装メモ

- Agent Core promptへ、feelingはemotionとintensityを持つ配列であることを明記した。
- `AgentCoreFlatOutputSchema`のfeeling説明と構造化出力repair messageへ同じ形状を明記した。
- Agent Core prompt testとtypecheckが成功した。
- 出力field名は`feeling`で正しい。エラーは配列要素の形状不一致である。
