---
created_at: 2026-12-16
status: doing
type: docs
plan: []
requirements: [追加]
requires: agent
---

# 344 相手の情報を集める仕組みの処理フローを文書化する

## Background

Issue 324〜338で、PersonBasicKnowledge、person_models、PersonKnowingProfile、Continuous Drive、AttentionCandidate、Reflection、Memory topic clusterを組み合わせた仕組みが追加された。処理単位の入力、出力、接続を確認できるドキュメントがないため、実行時の流れを整理する。

## Scope

- `docs/note/`に相手の情報を集める仕組みのMarkdownを作成する。
- 情報の不足から行動が生まれ、その結果として情報が集まる循環をMermaidで示す。
- モジュールごとの入力、出力、接続先を整理する。

## Out of scope

- 実装の変更。
- 新しい要件の決定。
- 評価シナリオの追加。

## Acceptance criteria

- [ ] AC-1: 実行時のデータの保存先と処理の流れを説明している。
- [ ] AC-2: 不足から行動、結果の保存までの循環をMermaidで示している。
- [ ] AC-3: 各モジュールの入力、出力、接続先を説明している。

## Tests

- ドキュメントのため自動テストなし。
