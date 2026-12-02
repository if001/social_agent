---
created_at: 2026-12-02
status: done
type: fix
plan: []
requirements: [NFR-8, FR-15]
requires: human
---

# 160 Tool execution の run/event 不一致で scheduler 全体を落とさない

元計画：なし（2026-12-02 の scheduler idle エラー）

## Background

scheduler idle で次のエラーが発生した。

```text
Tool execution does not belong to this run or is not allowed
```

`PostgresRuntimePersistence.#validateTools` は、result の Tool execution が
現在の run / event と一致しない、又は availableTools にない場合に
commit / recordFailure 全体を失敗させていた。

そのため、Tool 監査レコードの不整合が Agent の結果や失敗記録まで
巻き戻し、scheduler が同じ target を失敗させ続けていた。

## Scope

- Tool execution を run / event / allowedTools で検証する
- 不整合レコードは commit / recordFailure から除外する
- 除外理由を structured log に記録する
- valid な Tool execution は従来どおり保存する
- 元の Agent 結果 / failure を落とさない
- Persistence に optional Logger を追加

## 実装メモ（完了）

- 不正 Tool execution を除外し、structured log に理由を残す。
- valid な Tool execution は保存する。
- レビュー: `docs/work/reviews/2026-12-02-issue-160.md`。

## Acceptance criteria

- [x] AC-160-1: 不正 Tool execution で commit が失敗しない。
- [x] AC-160-2: 不正 Tool execution は保存されない。
- [x] AC-160-3: valid Tool execution は保存される。
- [x] AC-160-4: 除外理由が log に残る。
- [x] AC-160-5: recordFailure も不正 Tool execution で失敗しない。

## Tests

- NFR-8: run / event 不一致の Tool execution を除外して commit できる。
- NFR-8: valid な Tool execution は保存される。
- FR-15: failure 記録が不正 Tool execution で落ちない。
