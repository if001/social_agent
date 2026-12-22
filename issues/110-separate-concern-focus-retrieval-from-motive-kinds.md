---
created_at: 2026-11-27
status: done
type: change
plan: []
requirements: [FR-8, FR-24, FR-69, FR-95, NFR-22]
ui: []
requires: agent
---

# 110 Concern検索をfocusとmotiveKindsで分離する

起点：Concernを `{ focus, motiveKinds }` へ正規化した後の検索レビュー。

## Background

`focus` は持続する関心の対象、`motiveKinds` はその対象が残る動機である。しかし現行の検索用embeddingとkeyword照合は、旧 `description + whyItMatters` を機械的に置換した `focus + motiveKinds` を使っている。動機の共通性だけで無関係な対象が近接することを防ぎ、Concernの自律的な選択と、新しい経験による影響照合を別の目的として扱う。

## Dependencies

- #109 done

## 差分

| 種別 | ID | 内容 | 文書 |
|---|---|---|---|
| MODIFIED | C-06 | Concernの検索では`focus`を意味検索の正本、`motiveKinds`を動機上の離散属性として扱う | spec/personal-agent-concept-design-restructured-v2.md |
| MODIFIED | FR-24 | experience batchからFocus Concernを束縛する候補取得の契約を明記する | docs/D2/REQUIREMENTS.md |
| MODIFIED | FR-69 | concern-dueのFocus選択と派生判断の境界を明記する | docs/D2/REQUIREMENTS.md |
| MODIFIED | FR-95 | Event後のFocus Concern選択との区別を明記する | docs/D2/REQUIREMENTS.md |

## 影響範囲

検索した語：`motiveKinds`、`focus`、`PostgresConcernEmbeddingLifecycle`、`ConcernReevaluation`、`concern_list`、`concern_due_focus`

| 場所 | 内容 | 対応 |
|---|---|---|
| spec/personal-agent-concept-design-restructured-v2.md C-06 | Concernの概念・field意味 | 更新済み |
| docs/D2/REQUIREMENTS.md FR-8, FR-24, FR-69, FR-95 | lifecycle / 候補束縛契約 | 更新済み |
| spec/personal-agent-implementation-design-v2.md §12, §29 | RuntimeとLLMの検索責務 | 更新済み |
| src/infrastructure/persistence/postgres-concern-embedding.ts | Concern retrieval embedding生成 | `focus`単独へ更新済み |
| src/infrastructure/persistence/concern-reevaluation-batch-repository.ts | experience batchからのFocus Candidate取得 | batch全体をqueryにするhybrid候補取得へ更新済み |
| src/infrastructure/tools/agent-context-tools.ts | 自律EventのConcern候補一覧 | `focus`と`motiveKinds`をAgentの選好用に維持するよう更新済み |
| tests/integration/persistence.test.ts | embedding / experience batchの永続化検証 | 更新・追加済み（共有test DB復旧待ち） |

## Scope

- Concern embeddingは`focus`だけから生成する。既存active Concernのindexは再生成できるようにする。
- active Concern一覧はRAGの正解選択ではなく、Agent CoreがSelf、Mood、Memory、Relationshipと`motiveKinds`を踏まえて現在取り組むConcernを選ぶための候補提示として維持する。
- experience batchからのFocus Concern候補取得は、同一Agentのactive Concernだけを対象に、batch内のMemory全体と`focus`のvector / keywordを使って順位付けし、最大一件をRuntimeが束縛する。
- `motiveKinds`はsemantic retrievalの本文・keyword対象から外し、Agent Coreへの選好情報として残す。明示的な離散filter又は同順位候補の補助以外には順位を支配させない。
- Concernにはcanonicalなsubject / 時刻の正本がないため、今回これらを候補除外に使わない。必要になった時は、Concernの所有・根拠との関係を先に設計する。
- 既存active Concernのembedding再生成用の安全な運用コマンドを用意する。DB schema変更が不要ならDrizzle migrationを追加しない。

## Out of scope

- Concernに新しいsubject fieldを永続化すること
- Concernのcreate / derive / close lifecycleの変更
- Agent CoreがConcernを自動的に選ぶための新しいLLM call
- motiveKindsを自然言語へ拡張すること

## Implementation notes

- `focus`は検索対象、`motiveKinds`は離散metadataという二層を保つ。Runtimeは意味や価値を確定せず候補を絞り、impactの意味判断は既存の軽量LLMに委ねる。
- batch内の複数Memoryは、各Memoryとの最大semantic scoreとbatch全体のkeyword一致を用いる。単一Memoryだけをqueryにしない。
- embeddingを再生成する場合は、active Concernの既存vectorを明示的にpendingへ戻してから既存backfill経路を利用する。`--apply`なしでは書き込まない。

## 上流への反映

| 文書 | 反映内容 | 状態 |
|---|---|---|
| spec/personal-agent-concept-design-restructured-v2.md C-06 | `focus`と`motiveKinds`の検索上の責務分離 | 反映済み |
| spec/personal-agent-implementation-design-v2.md §12, §29 | 候補取得とAgent選好の詳細 | 反映済み |
| docs/D2/REQUIREMENTS.md FR-24, FR-69, FR-95 | Runtime候補束縛の要件 | 反映済み |

## Acceptance criteria

- [x] AC-110-1：Concern retrieval embeddingはactive Concernの`focus`だけから生成され、`motiveKinds`が同じでも無関係なfocusを近接させない。
- [x] AC-110-2：経験batchの複数Memoryのいずれかと関連するactive ConcernだけがFocus候補になり、Runtimeは最大一件を束縛する。
- [x] AC-110-3：`motiveKinds`は自律EventのConcern候補一覧とAgent Coreの選好判断に残るが、semantic / keyword候補順位には混在しない。
- [x] AC-110-4：既存active Concernのembeddingを明示的に再生成でき、inactive又は論理削除済みConcernを対象にしない。
- [x] AC-110-5：C-06、FR-24、FR-69、FR-95および実装詳細が同じ責務分離を記述し、`spec-analyze change`でCRITICAL / HIGHがない。

## Tests

- FR-24：experience batchの二件目のMemoryだけが関連するConcernをFocus候補として束縛できる。
- FR-69：Concern-dueはRuntime束縛済みの一件だけを読み、`motiveKinds`の共通性だけではFocusを選ばない。
- FR-95：Event後のimpact判定はFocus Concernの`motiveKinds`を入力として保持しつつ、対象選択は`focus`関連性に基づく。
- NFR-22：候補順位付けは`focus`へのvector / keyword取得に限定し、impactの意味判断はLLM契約に残る。

## 実装メモ

- `focus`の更新又はstatus変更では、`ConcernRepository`が当該indexだけを`pending`へ戻す。通常Event、Reflection、正規化scriptはcommit後にpendingなactive indexだけを既存backfill経路で生成する。`motiveKinds`だけの更新はvectorを無効化しない。
- 既存active Concernの一括更新は `pnpm concern:embed:migrate -- --agent-id <id> --refresh-active` を使う。inactive／論理削除済みConcernは対象外。
- 新しいDrizzle管理test DBで `pnpm test:integration` を実行し、76 testsが成功した。
- `pnpm typecheck`、`pnpm lint`、`pnpm test -- --reporter=dot`（45 files / 324 tests）およびtrace check（ERROR 0）が成功した。既存のWARN 10件は本Issueの変更対象外。
