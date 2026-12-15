---
created_at: 2026-12-14
status: stop
type: change
plan: []
requirements: [FR-90, FR-94, NFR-12]
requires: agent
---

# 303 PersonKnowingProfileとContinuous Driveを実装する

## Background

Memoryのincremental clusterとperson_modelsから相手を知っている度合いを算出し、Attention候補へ反映する。

## Dependencies

- 301
- 302

## Scope

- Memory保存時にembeddingを同期生成し、clusteringを別transactionで行う。
- person_topic_clusters / assignmentsで増分clusterを更新する。
- PersonKnowingProfileを計算する。
- name-gap / basic-gap / person-depth / concern候補とContinuous Drive scoreを実装する。
- ConcernFocusContextへprofileを渡す。
- Attentionの旧候補と旧weighを削除する。
- DBのembedding_status pending / failed前提を削除する。

## Out of scope

- Debug UI（304）。
- 評価scenarioの追加（304）。

## Implementation notes

- clusterはsize 1から、topicはsize 2以上。
- assign / merge / split条件は設計メモに従う。
- embedding provider/configがない場合だけembeddingはnull。
- provider設定時の生成失敗はMemory保存を失敗させる。
- 同じEventのMemoryもそれぞれassignする。

## Acceptance criteria

- [ ] AC-1: PersonKnowingProfileが算出される。
- [ ] AC-2: Attention候補にname-gap / basic-gap / person-depth / concernがある。
- [ ] AC-3: name不足時にname-gapが最優先になる。
- [ ] AC-4: 基本情報・人となりが蓄積するとperson-depth / concernの重みが上がる。
- [ ] AC-5: Memory更新時にcluster assignmentが更新される。

## Tests

- FR-90 / FR-94: profileとAttentionのunit test。
- NFR-12: integration testでMemory保存とcluster更新を確認する。

## 分割後

残りのScopeを分割した。

- 329 memory embedding / cluster update
- 330 topic cluster merge
- 331 concern focus profile
