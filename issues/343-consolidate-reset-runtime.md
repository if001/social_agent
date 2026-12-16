---
created_at: 2026-12-16
status: done
type: change
plan: []
requirements: [NFR-11]
requires: agent
---

# 343 runtime:resetへreset処理を統合しwebデータを保持する

## Background

`data:reset-agent`と`runtime:reset`でreset処理が重複していた。Agentをinitial-selfから再初期化し、全Agentを再起動可能な状態へ戻す用途では、`runtime:reset`を正規のreset処理とする。web系のデータだけを残し、`data:reset-agent`は削除する。

## Scope

- `data:reset-agent`のpackage scriptと`scripts/reset-agent-data.ts`を削除する。
- `runtime:reset`でweb_snapshots / web_resourcesとvar/web-archiveを保持する。
- `runtime:reset`でPersonBasicKnowledge、会話、背景経験、topic clusterなど、web系以外のruntime dataも削除する。
- `runtime:reset`はagents / agent_families / agent_lock_keysとwebデータを残し、agent_states / person_models / initial Concern / schedulesをinitial-selfから再構築する。
- 削除対象と保持対象をintegration testで確認する。

## Out of scope

- Botの自動停止。
- Webデータの削除・再取得。
- Agentの個別指定reset。

## Acceptance criteria

- [x] AC-1: data:reset-agentが存在しない。
- [x] AC-2: runtime:resetがwebデータとwebアーカイブを保持する。
- [x] AC-3: PersonBasicKnowledge、会話、背景経験、topic clusterがresetで削除される。
- [x] AC-4: reset後にAgentがinitial-selfから再起動可能な状態になる。
- [x] AC-5: testが通る。

## Tests

- NFR-11: reset-runtime integration test。


## 実装メモ

- `data:reset-agent`のpackage scriptと`scripts/reset-agent-data.ts`を削除。
- `runtime:reset`の削除対象へPersonBasicKnowledge、会話、背景経験、person topic cluster、prediction/G3、observation gate、experience integration、self change/reflection子テーブルなどを追加。
- `web_snapshots` / `web_resources`は削除せず保持。
- `src/reset-runtime.ts`はqueueだけをarchiveし、`var/web-archive`を保持。
- Agent identity、agent_states、schedules、person_models、initial Concernはinitial-selfから再作成する。
- resetのintegration testでwebテーブル保持と追加削除対象を確認。
