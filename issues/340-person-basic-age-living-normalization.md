---
created_at: 2026-12-16
status: done
type: change
plan: []
requirements: [FR-90, NFR-12]
requires: agent
---

# 340 PersonBasicのage / livingSituationを他の基本情報と同じ扱いにする

## Background

設計メモの確認で、age / livingSituationがbasicCoverageとAttention候補から特別扱いされている点が確認された。ユーザー方針により、age / livingSituationもPersonBasicの他のfieldと同じ扱いにし、basicCoverageにも含める。

## Scope

- age / livingSituationをbasicCoverageの重み対象へ追加し、全fieldの重みを正規化する。
- ageのaskPolicyをdo-not-askからif-relevantへ変更する。
- Desire Selector、response skill、要件・設計メモからage / livingSituation専用の質問禁止・Attention除外を削除する。
- Attentionのbasic-gap候補へage / livingSituationを含める。
- testを更新する。

## Out of scope

- PersonBasicKnowledgeのfield集合や保存形式の変更。
- PersonBasic抽出のRAG方式の変更。

## Acceptance criteria

- [x] AC-1: age / livingSituationがbasicCoverageに含まれる。
- [x] AC-2: age / livingSituationがbasic-gap候補の対象になる。
- [x] AC-3: askPolicy / prompt / skillからage / livingSituation専用の禁止がなくなる。
- [x] AC-4: testが通る。

## Tests

- FR-90 / NFR-12: profile / Attention / prompt / integration test。


## 実装メモ

- `basicFieldWeights`へ`livingSituation: 0.05`と`age: 0.05`を追加し、合計1.10でbasicCoverageを正規化する。
- ageのaskPolicyを`if-relevant`へ変更。livingSituationは元から`if-relevant`。
- attentionのbasic-gapからage / livingSituation除外を削除。
- Desire Selector prompt、response skill、REQUIREMENTS、設計メモ、specからage / livingSituation専用の禁止を削除。
- profile評価fixtureのbasicCoverageを、既知fieldのbasicFieldCoverageから算出するよう修正。
- basicCoverage・basicGaps・prompt・skillのtestを更新。
