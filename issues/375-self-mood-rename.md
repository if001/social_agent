---
created_at: 2026-12-20
status: created
type: change
plan: []
requirements: [FR-9, FR-90]
requires: agent
---

# 375 Reflectionのself-mood targetとskillをselfへ改名する

起点: [動機・感情・社会性・substrateのモデル](../docs/note/2026-12-19-motivation-emotion-sociality-model.md)

## Background

Reflection targetはすでにSelfの人物像を更新するが、`self-mood`という旧名と`reflection-self-mood` skillが残っている。一方でReflectionPlanとエラーは`self`を使っている。名前とDBのcheck constraintを揃える。

## Dependencies

- [373](373-motivation-model-cleanup-and-docs.md)

## Scope

- ReflectionTargetの`self-mood`を`self`へ改名する。
- target順、Reflection plan、error mapping、Postgres reflection、Reflection harnessを更新する。
- `skills/reflection-self-mood/`を`skills/reflection-self/`へ改名し、frontmatterとpromptを更新する。
- `reflection_attempts`と`reflection_tool_executions`のtarget checkを`self`へ変更し、既存データを移行する。
- 既存の`self-mood`参照をtestから削除する。

## Out of scope

- Selfの更新条件そのものの変更。
- SelfChange Reflectorの改名。

## Implementation notes

- DB migrationはdrizzle kitで生成する。既存targetを`self`へ移行するデータ処理を含める。
- `self`はReflectionPlanの既存field名と揃える。
- skillは検索名も`reflection-self`へ変更する。
- 既存の`self-mood` targetを読み続ける後方互換は持たない。

## Acceptance criteria

- [ ] AC-1: ReflectionTargetに`self`が入り、`self-mood`がなくなる。
- [ ] AC-2: Reflectionのprompt、harness、skillが`self`を使う。
- [ ] AC-3: DBのtarget checkと既存データが`self`へ移行される。
- [ ] AC-4: `self-mood`を参照するtestが削除または更新される。

## Tests

- FR-9: Reflection self targetがSelfを更新する。
- FR-90: Reflectionのtargetとstatusが`self`で記録される。
