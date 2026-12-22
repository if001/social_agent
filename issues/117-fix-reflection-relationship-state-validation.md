---
created_at: 2026-11-28
status: done
type: fix
plan: []
requirements: [FR-42, NFR-8]
ui: []
requires: agent
---

# 117 Relationship Reflector commitを局所State検証へ修正する

## Background

Relationship Reflectorが有効な差分を返しても、commit層が`mood`を含まない部分Stateを`AgentStateSchema`で検証している。そのためMoodが必須の現在契約では`state.mood`欠落として必ず失敗する。

## Dependencies

- #115 done

## Scope

- Relationship commitで必要なRelationship配列だけをDomain schemaで検証する。
- Reflection入力とLLMのRelationship出力契約を変更しない。
- 現行Mood必須StateでもRelationship差分がcommitできる回帰テストを追加する。

## Out of scope

- Relationship Reflectorの出力候補やoperation schemaの再設計。
- Relationship本文の意味的な正規化。

## Implementation notes

- Relationship更新はMoodを読まず、Moodを更新しない。全State schemaを満たすために無関係なStateを取得・合成しない。
- 本修正はFR-42の対象別Reflector commitと、NFR-8の一貫したState更新を回復する実装修正である。一次仕様の変更は不要。

## Acceptance criteria

- [x] AC-117-1：Relationship Reflectorのcommitが、Moodを含まない局所読み込みをAgent State全体として検証しない。
- [x] AC-117-2：有効なRelationship upsert / remove差分が、現在のMood必須State契約の下でcommitされる。
- [x] AC-117-3：Reflection入力、Relationship ReflectorのLLM出力schema、Moodの永続値は変更しない。

## Tests

- FR-42：Relationship Reflectorの有効な差分を対象別にcommitできる。
- NFR-8：Relationship更新はStateの無関係なMoodを欠落させず、更新transactionを完了できる。

## 影響範囲

検索した語：`AgentStateSchema.parse`、`#commitRelationshipTarget`、`RelationshipReflectorOutputSchema`。

| 場所 | 内容 | 対応 |
|---|---|---|
| `src/infrastructure/persistence/postgres-reflection.ts` | Relationship target commit | 更新する |
| `tests/integration/persistence.test.ts` | Reflection永続化 | 回帰テストを追加する |
| `src/application/reflection.ts` | LLM出力schema | 更新しない |
| `docs/D2/REQUIREMENTS.md` | FR-42 / NFR-8 | 更新しない。既存要件への修正のため |

## 上流への反映

| 文書 | 反映内容 | 状態 |
|---|---|---|
| `docs/D2/REQUIREMENTS.md` | 既存FR-42 / NFR-8への実装整合 | 不要 |

## 実装メモ

- `#commitRelationshipTarget` はRelationship配列だけを`RelationshipSchema.array()`で検証する。Moodはこのtargetの入力でも更新対象でもない。
- `tests/integration/persistence.test.ts` に、現在のMood必須StateでRelationship upsertがcommitできる回帰テストを追加した。修正前は`state.mood`欠落のZodErrorでredになった。
- 検証：Reflection永続化統合テスト59件、Reflection unit test 40件、typecheck、lint、ID trace check（ERROR 0、既存WARN 8）。
