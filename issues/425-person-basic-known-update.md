---
created_at: 2026-12-24
status: doing
type: change
plan: []
requirements: [FR-90, FR-94]
requires: agent
---

# 425 PersonBasicKnowledgeのvalue claim簡素化とknown更新を実装する

## Background

Issue 424でPersonBasicKnowledgeの収集とknown更新の設計を定めた。

- `personBasicClaim`は`value`だけを持つ
- `assertion`と`confidence`は削除する
- 新しいMemoryが`lastConfirmedAt`より後の`occurredAt`を持つ場合は、known fieldも再抽出する
- 抽出単位に`currentValue`と`lastConfirmedAt`を渡す
- 現在値と同じvalueは確認、異なるvalueは上書き、claimなしは変更なし
- known上書きでは以前のvalueを保存しない
- 日次Reflectionとperson-reviewの既存経路を使う

現在の実装には、claimに`assertion`と`confidence`がある、knownのfieldを新しいMemoryがあってもstaleまでスキップする、抽出単位に現在値が入らない、という差異がある。

## Dependencies

- 424（done）

## Scope

- `personBasicClaim`から`assertion`と`confidence`を削除する
- `PersonBasicExtractionUnit`と`ReflectionInput.personBasicTarget`に`currentValue`と`lastConfirmedAt`を追加する
- `personBasicUnits`で、新しいMemoryがあるknown fieldも再抽出対象にする
- `commitPersonBasicTarget`をvalueだけのclaimで更新できるようにする
- 現在値と同じvalueはevidenceと`lastConfirmedAt`だけを更新し、異なるvalueは上書きする
- 現在値と矛盾する複数のclaimは保存しない
- Reflectionのperson-basic promptとskillを新しいclaim仕様へ合わせる
- 既存testのclaim fixtureを更新し、known更新のtestを追加する

## Out of scope

- DB schema、migration、新しい永続フィールドの追加
- knownの更新履歴保存
- `stale`の閾値・status保存方法の変更
- `lastAskedAt`の追加
- 即時（Reflection外）のPersonBasicKnowledge更新
- Desire SelectorやEmotion runtimeの計算変更

## Implementation notes

- claimが省略された場合とvalueが空の場合は更新しない。
- 既存known rowに対して新しいMemoryがあるかを、同じsubjectのMemoryのoccurredAtとrowのlastConfirmedAtから判定する。
- 既存valueとclaim.valueが同じ場合は、status=knownのままvalueを維持し、evidenceMemoryIdsとlastConfirmedAtを更新する。
- 異なる場合はvalueを上書きし、evidenceMemoryIdsとlastConfirmedAtを更新する。以前のvalueは保持しない。
- 複数の新しいMemoryが矛盾して値を確定できない場合、Reflection modelはclaimを省略する。
- 既存のstale経過時間による候補選択は変更しない。
- 日次Reflectionとperson-reviewの起動経路は変更しない。

## Acceptance criteria

- [ ] AC-425-1: `PersonBasicClaimOutputSchema`から`assertion`と`confidence`が削除され、claimはvalueだけになっている。
- [ ] AC-425-2: PersonBasicKnowledgeの抽出単位に現在値とlastConfirmedAtが入り、Reflectionへ渡される。
- [ ] AC-425-3: knownで新鮮なfieldも、lastConfirmedAtより後のoccurredAtを持つMemoryがあれば再抽出unitになる。
- [ ] AC-425-4: knownの同じvalueは確認としてlastConfirmedAtとevidenceを更新し、異なるvalueは上書きする。claimなしは何もしない。
- [ ] AC-425-5: 以前のvalueを保存するカラム・履歴tableを追加していない。
- [ ] AC-425-6: reflection-person-basic skill、prompt、既存testsがassertion/confidenceを参照しない。
- [ ] AC-425-7: test、型検査、trace_checkが成功し、spec-analyze changeでCRITICAL/HIGHがない。

## Tests

- `tests/unit/reflection.test.ts`: claimのvalueだけを許可し、assertion/confidenceを削除したschema
- `tests/integration/persistence.test.ts`: 新しいMemoryがあるknown fieldがpersonBasicUnitsに含まれ、currentValueとlastConfirmedAtを返す
- `tests/integration/persistence.test.ts`: knownと同じvalueをclaimするとlastConfirmedAtとevidenceを更新し、異なるvalueは上書きする
- `tests/integration/persistence.test.ts`: claimなしは既存known valueを変更しない
- `tests/integration/persistence.test.ts`: 新しいMemoryがないknown fieldは再抽出unitにしない
