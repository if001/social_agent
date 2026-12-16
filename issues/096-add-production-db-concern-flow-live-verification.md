---
created_at: 2026-11-26
status: done
type: change
plan: []
requirements: [FR-24, FR-25, FR-69, NFR-6, NFR-8]
ui: []
requires: agent
---

# 096 本番DBでConcern flowを実LLM検証する

## Background

既存のlive E2Eは実Ollamaと本番PostgreSQLクラスタを使うが、`live_e2e_*` の隔離databaseで実行する。本番アプリDBのschemaで、Experience Integrationからexperience batch、concern-dueまでが実際に通る検証はない。

## Scope

- `LIVE_PRODUCTION_DB_TEST=true` を明示した時だけ、本番`POSTGRES_URL`へ隔離した`live-production-*` Agent/Concern/Eventを作るlive E2Eを追加する。
- 実Ollamaでuser-message、Experience Integration、Memory/experience batch、Schedulerのconcern-due、commitを検証する。
- 外部Discord配送は使わず、in-memory queueで検証する。
- 検証終了後に隔離Agentに属する行を削除する。

## Out of scope

- `shiro` / `aka` の既存データを入力・更新すること。
- 通常の`pnpm test:live`で本番DBへ書込むこと。

## Acceptance criteria

- [x] AC-096-1：明示フラグなしでは本番DB E2Eはskipされる。
- [x] AC-096-2：明示フラグありでは実OllamaによるExperience Integrationが完了し、event experienceとMemory/experience batchの結果を本番DBで検証できる。
- [x] AC-096-3：pending batchが形成された場合、Schedulerが一度だけclaimしconcern-dueのcommit/consume又はretry状態を確認できる。
- [x] AC-096-4：検証用Agentに属するデータをcleanupし、通常Agentのデータを操作しない。


## 実行結果とBlocker（2026-12-16）

実行:

```bash
LIVE_PRODUCTION_DB_TEST=true node --env-file=.env ./node_modules/vitest/vitest.mjs run --config vitest.live.config.ts tests/live/production-concern-flow.test.ts
```

結果: 失敗。実PostgreSQLの`app.agent_families`に現行schemaにない`shared_disposition` / `base_instruction`がNOT NULLで残っており、`initializeAgent`のinsertが失敗した。

- 本番DBへの書込みはテストの隔離Agent作成前段で止まり、`live-production-%` Agentは残っていないことを確認した。
- 本番DBのschema migrationはこれまでのIssue 045（requires human）の範囲であり、エージェントの判断で本番DBへmigrationを適用していない。
- Issue 045の本番migration完了後に、同じlive E2Eを再実行する必要がある。


## 最終実行結果（2026-12-16）

ユーザーが本番DBへmigration 0085〜0091を適用した後、`LIVE_PRODUCTION_DB_TEST=true`でlive E2Eを再実行し、成功した。

- 実OllamaによるExperience Integration、event experience、Memory、concernReevaluationBatchの作成を本番DBで確認した。
- Experience Integrationのcompleted直後にreevaluation処理が並行するため、batchのread-backを待つようtestを修正した。
- live E2E実行後、`live-production-%` Agentが0件であることを確認した。
- 記録: docs/work/test-runs/2026-12-16-issue-096.md
