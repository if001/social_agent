---
created_at: 2026-12-16
status: doing
type: change
plan: []
requirements: [FR-90, FR-94, NFR-11]
requires: agent
---

# 345 会話の区切りでPersonBasicKnowledgeとperson_modelを更新する

## Background

PersonBasicKnowledgeとperson_modelの更新は日次の全体Reflectionだけで行われている。会話の区切りでperson-basicとrelationshipだけを更新すると、名前を答えた直後もAttentionがname-gapを出し続ける時間を短くできる。

## Scope

- 会話の区切り用のperson-review triggerを追加する。
- 条件は、最後のEventから一定時間新しいEventがなく、かつ前回のReflection完了後に未処理のEventまたはMemoryが一定数あり、新しいMemoryがあることとする。
- 待ち時間と必要件数を環境変数で設定する。
- person-reviewはperson-basicとrelationshipだけを実行し、Memory・Concern・SelfChangeの更新は行わない。
- person-reviewの完了が、日次のReflectionのEvent windowを進めないようにする。
- schedule、Reflection scope、config、testを更新する。

## Out of scope

- Agent Coreが質問した基本情報fieldの即時抽出。
- 日次のReflection全体の頻度変更。
- 既存のMemory embedding、cluster assignment、Concern lifecycleの変更。

## Acceptance criteria

- [ ] AC-1: 最後のEventから設定時間が経過し、未処理EventまたはMemoryがしきい値以上で、新しいMemoryがある場合だけperson-reviewが動く。
- [ ] AC-2: person-reviewはperson-basicとrelationshipだけを実行する。
- [ ] AC-3: 待ち時間としきい値を環境変数で設定できる。
- [ ] AC-4: person-reviewの完了が日次ReflectionのEvent windowを進めない。
- [ ] AC-5: testが通る。

## Tests

- FR-90 / FR-94 / NFR-11: scheduler、Reflection scope、config、integration test。
