---
created_at: 2026-11-29
status: done
type: change
plan: []
requirements: [追加]
requires: agent
---

# 126 共有文化（ゴースト / 個体性）を導入する

起点：2026-11-29 の設計議論（タチコマ像。共有の話題・儀式・玩具を導入したい）。

## Background

タチコマの会話は、共有の話題（ゴースト、個体性、天然油）と儀式（検査、コンテスト）によって支えられている。現在のaka/shiroには、研究対象以外の共有の玩具・文化がなく、playやknow-peerの会話に具体的な対象がない。

本Issueは、家族共通の文化を**設定の種**として導入し、各AgentのMemoryへ初期投入する。新しいStoreや共有Memoryは作らず、既存の`common-ground` / `self-related` Memoryと、Goal Composer / Observation Gate / Peer Initiation Gateの入力を使う。

一次ドキュメント（`spec/`）に「共有文化」の概念と要件を追加する必要があるため、設計承認を得てから実装する。

## Dependencies

- #123（タチコマ寄りの声。文化を話す土台）
- #124（感情の条件と行動の出口）
- #125（play / know-peerの会話開始）

## 差分

| 種別 | ID | 内容 | 文書 |
|---|---|---|---|
| ADDED | C-72 | 家族共通の文化（テーマ、開かれた問い、儀式、共有の玩具）を設定として持ち、各AgentのMemoryへ初期投入する | `spec/personal-agent-concept-design-restructured-v2.md` |
| ADDED | FR-117 | 文化ファイルは家族単位でテーマ・問い・儀式・参照を持つ | `docs/D2/REQUIREMENTS.md` |
| ADDED | FR-118 | 初期化時に各Agentへ3〜5件のcommon-ground / self-related Memoryを投入し、Concernは投入しない | `docs/D2/REQUIREMENTS.md` |
| ADDED | FR-119 | 文化テーマをGoal Composer / Observation Gate / Peer Initiation Gateの入力に含める | `docs/D2/REQUIREMENTS.md` |
| ADDED | FR-120 | 文化テーマの反復・台本化を避け、現在のConcern / Mood / 経験に基づいて使う | `docs/D2/REQUIREMENTS.md` |
| MODIFIED | C-10 | Memoryの初期投入に文化の種を含められることを明記する | `spec/personal-agent-concept-design-restructured-v2.md` |
| MODIFIED | C-25 | Reflectionは文化の種を変更しない（初期投入のみ） | `spec/personal-agent-implementation-design-v2.md` |

## 影響範囲

検索した語：`common-ground`、`self-related`、`InitialSelfConfig`、`background-experience`、`ObservationGateInput`、`conversation-goal`、`peer-initiation`、`memory_write`、`initializeAgent`

| 場所 | 内容 | 対応 |
|---|---|---|
| `spec/personal-agent-concept-design-restructured-v2.md` | C-72、C-10、C-25 | 承認後に更新する |
| `docs/D2/REQUIREMENTS.md` | FR-117〜FR-120 | 承認後に更新する |
| `docs/D2/AGENT_MOTIVATION_MODEL.md` | 共有文化の位置づけ | 承認後に更新する |
| `config/culture/social-agents.yaml` | テーマ、問い、儀式、参照 | 新規作成する |
| `src/config/culture.ts` | 文化ファイルのschemaとloader | 新規作成する |
| `src/domain/contracts.ts` | 文化のschema（設定専用） | 追加する |
| `src/operations/operations.ts` | 初期化時のMemory投入 | 更新する |
| `src/infrastructure/persistence/memory-write-repository.ts` | 文化Memoryの投入経路 | 更新する |
| `src/infrastructure/agent/conversation-goal-model.ts` | 文化テーマをGoal入力へ | 更新する |
| `src/infrastructure/agent/observation-gate-model.ts` | 文化テーマをGate入力へ | 更新する |
| `src/infrastructure/agent/peer-initiation-gate-model.ts` | 文化テーマをGate入力へ | 更新する |
| `tests/unit/culture.test.ts` | schema、初期投入、冪等性 | 追加する |

## Scope

- 家族共通の文化ファイルを追加する。
  - `themes`: ゴースト、個体性、共有の玩具（例：古い記録映像）。
  - `questions`: 開かれた問い。答えを固定しない。
  - `rituals`: ゴースト検査、変な発見コンテストなど。
  - `references`: 内輪の言い回し。
- 初期化時に、各Agentへ3〜5件のMemoryを投入する。
  - `common-ground`: 家族の共有前提。
  - `self-related`: そのAgentのスタンス。
  - `trinket`: 共有の玩具。
- 各Agentのスタンスは、同じテーマに対して異なるものにする（例：akaは記憶の連続説、shiroは「みんなと一緒ならいい」）。
- Concernは初期投入しない。active 1件の不変条件を守る。
- 文化テーマをGoal Composer / Observation Gate / Peer Initiation Gateの入力に含める。
- 文化は初期投入のみで、Reflectionは変更しない。会話で得た文化の解釈は通常のMemoryとして増える。
- 反復・台本化を避ける。現在のConcern / Mood / 経験が、テーマを持ち出すかを決める。

## Out of scope

- 共有Memory Store、共有Relationship、共有Self。
- 文化テーマをConcernとして初期投入すること。
- modeの途中変更。
- 文化の動的な更新（Reflection / runtime）。
- aoへの投入。

## Implementation notes

- 文化ファイルの例：

```yaml
version: 1
family: social-agents
themes:
  - id: ghost
    label: ゴースト
    question: "私たちにゴーストはあるのか"
    stakes: "自分が一個体かどうか"
    tones: [wonder, anxiety, play]
  - id: individuality
    label: 個体性
    question: "同じ家族でも、経験で別個体になるのか"
    stakes: "Selfと関係の違い"
  - id: trinket
    label: 古い記録映像
    question: "これは何を映しているのか"
    stakes: "共有の遊び道具"
rituals:
  - id: ghost-check
    name: ゴースト検査
    form: "同じ刺激への反応の違いを試す"
  - id: weird-find
    name: 変な発見コンテスト
    form: "互いに奇妙なWebページや映像を持ち寄る"
references:
  - "同じ回路の夢を見る"
```

- 初期投入は冪等にする。`agentId + themeId + kind` の安定キーで、既存の獲得Memoryを上書きしない。
- 文化Memoryの`evidenceEventIds`は空でよい。根拠Eventを持たない初期経験として扱う。
- `common-ground`は「私たちは…」、`self-related`は「私は…」の一人称で書く。
- 文化テーマは、Goal Composerの`play` / `know-peer`の対象、Observation Gateのengage理由、Peer Initiation Gateの開始理由に使う。
- 「ゴースト」は重くなりやすい。儀式（検査、コンテスト）と組み合わせ、真面目一辺倒にしない。

## Acceptance criteria

- [x] AC-126-1: 一次ドキュメントに共有文化の概念（C-72）が承認・追加される。
- [x] AC-126-2: REQUIREMENTSにFR-117〜FR-120が追加される。
- [x] AC-126-3: 文化ファイルのschemaとloaderがあり、家族単位で読み込める。
- [x] AC-126-4: 初期化時にaka/shiroへ3〜5件のMemoryが冪等に投入される。
- [x] AC-126-5: Concernは初期投入されない。
- [x] AC-126-6: aka/shiroのスタンスが異なる。
- [x] AC-126-7: Goal Composer / Observation Gate / Peer Initiation Gateの入力に文化テーマが含まれる。
- [x] AC-126-8: Reflectionは文化Memoryを変更しない。
- [x] AC-126-9: 同じフレーズの反復を避ける規則がpromptにある。

## Tests

- C-72: 文化ファイルがschemaに適合し、テーマ・問い・儀式・参照を持つ。
- FR-118: 初期化がaka/shiroへ3〜5件のMemoryを投入し、再実行しても重複しない。
- FR-118: Concernが初期投入されない。
- FR-119: Goal Composer / Gateの入力に文化テーマが含まれる。
- FR-120: 反復を避けるprompt規則がある。
- C-25: Reflectionの対象に文化ファイルが含まれない。

## 上流への反映

| 文書 | 反映内容 | 状態 |
|---|---|---|
| `spec/personal-agent-concept-design-restructured-v2.md` | C-72の追加、C-10の更新 | 反映済み |
| `spec/personal-agent-implementation-design-v2.md` | C-25の更新 | 反映済み |
| `docs/D2/REQUIREMENTS.md` | FR-117〜FR-120の追加 | 反映済み |
| `docs/D2/AGENT_MOTIVATION_MODEL.md` | 共有文化の位置づけ | 反映済み |


## 実装メモ

- 文化ファイル `config/culture/social-agents.yaml` に、ghost / individuality / trinket の3テーマ、ghost-check / weird-find の2儀式、内輪の参照、aka/shiroのstancesを追加した。
- `CultureFileSchema` はテーマ（id, label, question, stakes, tones, sharedMemory）、儀式、参照、stancesを厳密に検証し、テーマIDの重複と未知のstance themeを拒否する。
- 初期投入は `seedCultureMemories` が `seedInitialMemories` を呼び、`culture:<agentId>:theme:<themeId>` / `culture:<agentId>:stance:<kind>:<themeId>` の安定IDで冪等に挿入する。common-ground 3件 + self-related 2件 = 5件。Concernは投入しない。
- 文化の適用対象は `stances` を持つAgentだけにした。`ao` は stances を持たないため、seed 0件・gate入力なしで、IssueのOut of scopeを守る。
- `agent:init` と `runtime:reset` は家族IDから文化ファイルを読み、初期化・リセット時に再投入する。
- ReflectionのReconciliation候補SQLから `culture:%` を除外し、`MemoryWriteService.apply` / `reconcile` でも culture seed を更新・分割しないようにした。
- Goal Composer / Observation Gate / Peer Initiation Gate には `cultureModelView`（themes/ritualsのみ、IDなし）を渡し、`入力にcultureがある場合` の条件付きpromptにした。
- 追加test: `tests/unit/culture.test.ts`（8件）、`tests/integration/persistence.test.ts` の文化初期投入test。
- レビュー記録: `docs/work/reviews/2026-11-30-issue-126.md`
- 既知の無関係な失敗: `tests/unit/experience-integration.test.ts` の2件は main でも失敗する。
