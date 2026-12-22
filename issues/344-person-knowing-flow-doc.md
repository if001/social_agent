---
created_at: 2026-12-16
status: done
type: docs
plan: []
requirements: [追加]
requires: agent
---

# 344 相手の情報を集める仕組みの処理フローを文書化する

## Background

Issue 324〜338で、PersonBasicKnowledge、person_models、PersonKnowingProfile、Continuous Drive、AttentionCandidate、Reflection、Memory topic clusterを組み合わせた仕組みが追加された。処理単位の入力、出力、接続を確認できるドキュメントがないため、実行時の流れを整理する。

## Scope

- `docs/work/notes/`に相手の情報を集める仕組みのMarkdownを作成する。
- 情報の不足から行動が生まれ、その結果として情報が集まる循環をMermaidで示す。
- モジュールごとの入力、出力、接続先を整理する。

## Out of scope

- 実装の変更。
- 新しい要件の決定。
- 評価シナリオの追加。

## Acceptance criteria

- [x] AC-1: 実行時のデータの保存先と処理の流れを説明している。
- [x] AC-2: 不足から行動、結果の保存までの循環をMermaidで示している。
- [x] AC-3: 各モジュールの入力、出力、接続先を説明している。

## Tests

- ドキュメントのため自動テストなし。


## 実装メモ

- `docs/work/notes/2026-12-16-person-knowing-flow.md`を作成。
- 保存先、全体フロー、不足から行動と収集までの循環、Continuous Drive、AttentionCandidate、各モジュールの入出力、更新経路を整理。
- レビューで次の誤りと不足を修正した。
  - MemoryはContextLoaderが読み、profile serviceは読まない
  - profileは対象subjectがある場合だけ計算する
  - basic-gapはcallNameを除く
  - concern候補はstate.concerns[0]を渡す現行実装を明記
  - Continuous DriveのpersonCoverageとcomputationのpersonCoverageを区別
  - topicBalanceはサイズ1のclusterも含む
  - ReflectionはMemoryとConcernも更新する
  - Reflectionのfield再確認はlastConfirmedAtの期限で判定する
