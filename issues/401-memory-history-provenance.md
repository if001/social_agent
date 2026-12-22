---
created_at: 2026-12-21
status: done
type: change
plan: []
requirements: [FR-56, FR-57, FR-58, NFR-17]
requires: agent
---

# 401 Memoryの履歴と来歴を保持する

起点: [不完全さ・曖昧さを低減する感情・自律サイクル](../docs/work/notes/2026-12-21-incompleteness-autonomy-emotion-cycle.md)

## Background

Memoryは更新時に現在の内容を上書きし、`memory_mutations`には操作種別・根拠Event・処理元は残るが、変更前の内容や版ごとの来歴は残らない。不完全なMemoryを後から検証し、「以前のAgentの事実」と現在のMemoryを比較するには、全履歴を保持する必要がある。

## Dependencies

Issue 399のconfidence削除後に実装する。

## Scope

- Memoryの作成・更新・split・reconcile・deleteに相当する変更で、変更前後の版をappend-onlyで保持する。
- Memory履歴に、content、kind、perspective、occurredAt、version、evidenceEventIds、sourceKind、sourceId、sourceEventId、sourceRunId、変更理由、変更時刻を保持する。
- 現在の`memories`は最新版として維持し、通常の検索結果を壊さない。
- Memory履歴を取得できるrepository/APIを追加する。
- migrationを作成し、既存Memoryの履歴も初期版として扱えるようにする。
- 要件・設計・testを更新する。

## Out of scope

- 通常想起への関連履歴の自動提示（Issue 403）。
- person_modelの履歴（Issue 402）。

## Implementation notes

- 履歴は削除しない。保存量の制限は将来の別判断とする。
- IDや内部来歴をモデルへ直接渡さない。モデル向けには必要な要約・時刻・出典区分だけを渡す。
- 履歴の内容を現在の事実として検索対象に混ぜない。参照用の履歴と現在のMemoryを区別する。

## Acceptance criteria

- [x] AC-1: Memoryの作成・更新・split・reconcile・deleteで履歴が残る。
- [x] AC-2: 現在のMemoryと過去版を区別して取得できる。
- [x] AC-3: 既存Memoryにも初期履歴が存在する。
- [x] AC-4: 現在のMemory検索・promptの挙動が維持される。
- [x] AC-5: migration、repository、test、要件・設計文書が更新される。

## Tests

- FR-57: Memory更新で旧内容・新内容・根拠・処理元が履歴として残る。
- NFR-17: Memory履歴から変更理由と来歴を監査できる。

## 実装メモ

- `memory_revisions` tableを追加し、create/update/split/seedの変更をappend-onlyで保存するようにした。
- 現在の`memories`を最新版として維持し、履歴は変更前後・version・根拠・処理元を保持する。
- `PostgresMemoryHistoryRepository`を追加した。
- migration 0099で既存Memoryのcurrent versionを履歴へbackfillする。
- 要件FR-57/NFR-17とARCHITECTUREを更新した。
