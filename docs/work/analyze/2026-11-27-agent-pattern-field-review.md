# 分析レポート：一般Agent実装との比較による過剰設計とフィールド棚卸し（2026-11-27）

## 対象

| 項目 | 内容 |
|---|---|
| 段階 | design review（読み取り専用） |
| 基準 | 修正後の `spec/` 3文書、`docs/D2/REQUIREMENTS.md`、`docs/D2/ARCHITECTURE.md`、`docs/D2/AGENT_MOTIVATION_MODEL.md` |
| 照合した実装 | `src/domain/contracts.ts`、`src/infrastructure/agent/*`、`src/infrastructure/persistence/*`、`skills/*` |
| 前提 | recipient は維持。Feelingは感情語、Moodは決定論的減衰。Concernは `focus + motiveKinds`。Concern / Memory の create・update・merge・fork・delete は必要。 |

## 1. 参照した一般実装と抽出したパターン

| 実装 | 状態・記憶の持ち方 | この設計への示唆 |
|---|---|---|
| [OpenAI Agents SDK](https://developers.openai.com/api/docs/guides/agents/running-agents) | 1 run = 1 turn の tool loop。Agent は `instructions + tools + output_type`。会話状態は Session に置き、run の入力には人格状態を積まない | コア契約は「instructions・tools・小さな出力」。人格状態は Memory 側へ |
| [Claude Agent SDK / Claude Code](https://platform.claude.com/cookbook/tool-use-automatic-context-compaction) | system prompt（CLAUDE.md）＋ tool loop ＋ subagent ＋ hooks。長い履歴は compaction で圧縮し、外部 state を正本にする | 永続規則はブロック/ファイル、履歴は圧縮。全履歴を型付き状態にしない |
| [Letta memory blocks](https://docs.letta.com/v1-sdk/memory/memory-blocks) | always-in-context のラベル付きブロック（文字数上限、agent が編集）＋ archival memory（検索）＋ sleep-time agent（背景で整理） | Self/Mood はブロック、Memory は archival、Reflection は sleep-time |
| [Mem0 v3](https://github.com/mem0ai/mem0/blob/dae67f74/docs/migration/platform-v2-to-v3.mdx?plain=1) | 単一パスの ADD-only。UPDATE/DELETE をやめ、競合は検索時の hybrid ranking で解消。記憶は累積する | 書込み時の merge/update 判断を減らし、時間・類似度・entity で読む側が解決 |
| [Generative Agents](https://arxiv.org/abs/2304.03442) | memory stream を recency + importance + relevance で検索し、periodic reflection で高次の要約を作る | importance は 1 つの数値、reflection は定期 1 本 |
| [CoALA](https://arxiv.org/abs/2309.02427) | working / episodic / semantic / procedural の 4 記憶 | kind は 2〜3 に畳める |
| [A-MEM](https://arxiv.org/abs/2502.12110) / [Zep](https://arxiv.org/abs/2501.13956) | ノート間リンク（Zettelkasten）、validity interval を持つ temporal graph | 更新は `supersedes` / `validAt` のリンクで表せる。version は必須でない |
| [Anthropic memory tool](https://platform.claude.com/cookbook/tool-use-context-engineering-context-engineering-tools) | `view` / `create` / `str_replace` / `insert` / `delete` / `rename` をモデルが呼ぶ | Memory/Concern の CRUD は「型付き schema」より「少数の操作 Tool」が一般的 |
| [LangMem](https://pypi.org/project/langmem/) | hot path（その場の検索・保存）と background manager（抽出・統合） | 時計は 2 つ（Event 直後 / 定期）に絞れる |

共通する傾向は、**「人格・感情・関心を個別の型付き状態として増やさず、instructions と検索可能なテキスト記憶に寄せる」**こと。状態を増やすほど、更新タイミング・整合性・テストの組み合わせが増える。

## 2. この設計が一般実装より重い点

| 指標 | 現状 | 一般実装の相場 | 差 |
|---|---:|---:|---|
| 永続概念 | 10（Self / Mood / Concern / Relationship / Memory / Background / Conversation Goal / Prediction / ScheduledTask / Event Experience） | 3〜5（instructions / memory / tasks / session） | 概念の境界説明が仕様の大半を占める |
| DB テーブル | 42 | 10〜20 | 監査・派生・別名テーブルが多い |
| Tool | 28 | 5〜15 | 参照系の重複が多い |
| Skill | 12 | 1〜4（system prompt + subagent） | 同じ規則が skill / schema / prompt / docs に重複 |
| Agent Core 入力の型 | 14 top-level | 5〜7 | 実際に model へ渡るのは約8。型が runtime の関心事を含む |
| Memory の意味フィールド | 11（kind / importance / retrievalPriority / perspective / purpose / sourceAgentId / evidence×2 / subjects / version / content） | 3〜5（content / kind / time / subject / salience） | 6 つは導出または未使用 |
| Concern の model 出力 | 6（operation / focus / motiveKinds / derivationReason / explorationMode / transition） | 2〜3 | 4 つは Event か Runtime から決まる |

## 3. フィールド棚卸し

判定の意味: **残す**（意味と消費者がある）/ **統合**（他の field と重複）/ **導出**（Runtime が決められる）/ **削除**（消費者がいない）。

### 3.1 Self

| field | 現状 | 判定 | 根拠・代替 |
|---|---|---|---|
| `identity` | 上限なし（16k） | 残す＋**上限** | 他 field は 600/400 なのに identity/disposition だけ無制限。writer 側で 800 程度に cap |
| `disposition` | 上限なし | **統合＋上限** | `dispositionTendency()` が「最初の文＋対話相手/相手/人と話を含む文」を正規表現で抜き 400 字に切っている。field が長すぎるための場当たりで、NFR-22（意味判定を正規表現でしない）とも緊張する。writer で 600〜800 に収め、runtime の切り出しを削除 |
| `selfStory` | 600 | 残す | Reflection の主出力 |
| `commitments` | 12件 × 400 | **削減** | 一般実装は pinned note 数件。6件程度にし、長期の関心は Concern（motive=commitment）へ |

### 3.2 Feeling / Mood

| field | 現状 | 判定 | 根拠・代替 |
|---|---|---|---|
| `EventFeeling[]` | 1〜3件必須、intensity 1〜5 | 残す（**0件許容**） | `min(1)` のため、感情が動かない Event でも感情を捏造する必要がある。`max(3)` のみにし、空を許す |
| `Affect.intensity` | 1〜5 | 残す | 3段階でも足りるが、1〜5 は軽い |
| `Mood.levels` | 10感情 × 0〜100 | **統合** | 実装は全感情を保持するが、大半は 0。上位 2〜3 感情だけ保持するか、`{emotion, intensity}` 1 本に。Mem0/Generative Agents は感情ベクトルを持たない |
| `AffectDynamics.emotions` | 感情ごとの halfLife / gain / max 上書き | **削除** | 設定の自由度に対して消費者がいない。default 1 本で十分 |
| `Mood.updatedAt` | 必須 | 残す | 減衰計算に必要 |

### 3.3 Desire / Concern

| field | 現状 | 判定 | 根拠・代替 |
|---|---|---|---|
| `Desire.focus` | 240字 | 残す | 今回の対象 |
| `Desire.intention` | 11値 | **統合** | `MotiveKind`（8値）と語彙が重複（understand/verify/explore/…）。合計19値の分類をモデルに強いるが、下流の消費者は prompt と評価ラベルだけ。**1つの 6〜7 値語彙**に統合 |
| `Concern.focus` | 240字 | 残す | 検索の正本（#110） |
| `Concern.motiveKinds` | 1〜3件 × 8値 | **削減** | embedding から外し（#110）、behavior の分岐には使わない。せいぜい 2 件、または単一 `motive` |
| `Concern.status` | active/satisfied/abandoned | 残す | close 理由として意味がある |
| `ConcernProposal.operation` | create / derive | **導出** | `concern_propose` は formation/idle（create）と due（derive）で公開が分かれる。`targetKind` から Runtime が決められる |
| `ConcernProposal.transition` | リテラル `"fork"` のみ | **削除** | 値が 1 つしかない field。スキーマの複雑さにしか寄与しない |
| `ConcernProposal.explorationMode` | deepen/bridge/distant | **移動** | 探索の助言であり状態ではない。skill / prompt の指示へ移し、保存 schema から外す |
| `ConcernProposal.derivationReason` | 800字 | **統合** | Activity の `reason` と同じ内容を二重に持つ。model 出力から外し、Runtime が Audit に書く |

### 3.4 Memory

| field | 現状 | 判定 | 根拠・代替 |
|---|---|---|---|
| `content` | 自然言語 | 残す | |
| `kind` | 5値 | **削減** | 実際の既定検索は 5 種すべて。`self-change` は Self 変更の監査（`state_changes`）であり検索対象の記憶ではない。`common-ground` は subject 2 件の semantic。**episodic / semantic の 2 値**＋自由タグへ |
| `importance` | 自然言語 | **削除** | writer が `importance: intent.reason` として **reason を代入**している。独立した意味を持っていない。順位に使うなら数値 `salience` を別に持つ |
| `retrievalPriority` | 4値 | **削除** | RRF スコアへの加算は ±0.002〜0.012 のみ（`postgres-retrieval-service.ts`）。`critical` は書き込まれない。confidence から機械的に決まる |
| `perspective` | self / user | **導出** | subject の有無から決まる。reconciliation では `"self"` 固定 |
| `purpose` | self-guidance / user-context | **導出** | 同上。reconciliation では `"self-guidance"` 固定 |
| `sourceAgentId` | Agent ID | **削除** | FR-89 で廃止済みの契約が table / retriever に残る |
| `relatedSubjectIds` + `memory_subjects` | 2経路 | 残す（1経路に） | join table を正本にし、配列は view で導出 |
| `evidenceEventIds` | 配列 | 残す | 根拠の追跡は必要 |
| `evidenceMemoryIds` | 配列 | **統合** | merge/fork の系譜は `relation`（derivedFrom / mergedFrom）で表す方が操作と一致する |
| `version` | 楽観ロック | 残す（update があるため） | ただし append-only + `supersedes` にすれば不要 |
| （追加）`status` | なし | **追加** | delete を論理削除で表す。active / merged / deleted |
| （追加）`relation` | なし | **追加** | fork / merge / supersede を 1 つの field（`{type, ids}`）で表す。要求された CRUD を最小の field で支える |

Memory の推奨形:

```ts
type Memory = {
  id: string;
  content: string;
  kind: "episodic" | "semantic";
  subjects: string[];
  occurredAt: string;
  salience: 1 | 2 | 3 | 4 | 5;          // importance と retrievalPriority の置換
  evidenceEventIds: string[];
  relation?: { type: "derived-from" | "merged-from" | "supersedes"; ids: string[] };
  status: "active" | "merged" | "deleted";
};
```

11 → 9 field。削ったのは importance / retrievalPriority / perspective / purpose / sourceAgentId / evidenceMemoryIds / version の 7、足したのは salience / relation / status の 3。

### 3.5 AgentCoreInput（model へ渡す契約）

現状の型は 14 top-level。しかし `deep-agent-harness.ts` が実際に prompt へ入れているのは、event / identity / dispositionTendency / persona / recentExperiences(2) / runtimeConstraints / previousAssessment / previousDesire / predictionContext の 9。`memories`・`state`・`availableTools`・`limits`・`run` の ID・`transport`・`memoryRetrievalTrace` は model に渡っていない。

| field | 判定 | 理由 |
|---|---|---|
| `run.runId/eventId/agentId/transport` | **model view から削除** | 監査・配送の関心事。ID を model に渡さない方針（FR-77）と一致 |
| `limits` | **削除** | Runtime が強制する。prompt に予算を書く必要はない |
| `availableTools` | **削除** | Tool binding と二重 |
| `memories` | **削除** | Tool 取得に統一済み |
| `memoryRetrievalTrace` | **削除** | 監査専用。model 契約に置く理由がない |
| `state` | **削除** | Concern / Relationship は Tool 取得。harness も serialise していない |
| `persona` + `currentSelf.identity` | **統合** | 2 つの「自分は誰か」。persona は表示名・口調、identity は自己認識。1 つの block にまとめる |
| `runtimeConstraints` | **移動** | 中身は `base_instruction` ＋ 固定 1 文。system prompt へ |
| `previousAssessment` / `previousDesire` / `recentExperiences` | **統合** | 3 つとも「直近ターンの記憶」。`recent: [{feeling, desire, action, outcome}]` の 1 配列で足りる |
| `predictionContext` | 残す | G1/G2 の縮小後は 1〜2 field |

推奨 model view（7 field）:

```ts
type AgentPrompt = {
  now: string;
  event: { kind: string; text: string; sender?: string };  // IDs なし
  self: { identity: string; disposition: string; commitments: string[] };
  recent: { feeling?: string; desire?: string; action?: string; outcome?: string }[];
  prediction?: { expected: string; matched?: string };
  constraints?: string;
  // memory / concern / relationship は Tool
};
```

### 3.6 Observation / RecentExperience / Event

| field | 判定 | 理由 |
|---|---|---|
| `Observation.context` / `provenance` / `causationId` / `correlationId` | **model view から削除** | 監査用。`Observation` 型に同居させるから漏れる |
| `Observation.actor.id` | **削除** | model には自然言語の表示名だけ（FR-77）。ID は Runtime |
| `Observation.source.id` | **削除** | 同上 |
| `RecentObservation.scheduler.explorationCandidates` | **移動** | formation 専用 payload が汎用型に埋まっている。Event payload 側へ |
| `RecentExperience.runId` | **削除** | model は使わない。監査は agent_runs にある |
| `Event.payload`（20+ の optional key） | **分割** | `targetKind` ごとの payload を union にし、共通 payload を 5 field に限定 |

### 3.7 ScheduledTask

| field | 判定 | 理由 |
|---|---|---|
| `id` / `agentId` / `executeAt` / `instruction` / `status` / `attempt` | 残す | 実行に必要 |
| `reason` | **削除** | 予約理由は audit 用。instruction と重複しやすい |
| `destination` | **統合** | 配送先は Event から解決する方針（recipient 以外）と揃える |
| `sourceEventId` / `sourceRunId` / `executionEventId` | **監査へ** | domain 契約から外し DB 列だけに残す |
| `createdAt` / `updatedAt` | 残す | |

12 → 8 field（うち 3 は監査専用）。

## 4. 重複・導出可能なフィールド（効果が大きい順）

1. **`MotiveKind`(8) と `DesireIntention`(11)** — 同じ「何をしたいか」の 2 語彙。19 値の分類をモデルに強いるが、下流は prompt とラベルのみ。6〜7 値に統合。
2. **`importance` / `retrievalPriority` / `reason`** — 3 つが「重要度」を表し、writer は reason を importance に代入し、priority は confidence から決める。**salience 1〜5 の 1 field** に。
3. **`perspective` / `purpose` / `subjects`** — 3 つが「誰の文脈か」を表す。subjects から導出可能。reconciliation では固定値。
4. **`persona` / `Self.identity` / `Self.disposition`** — 「自分は誰か」が 3 か所。Self に統合。
5. **`ConcernProposal.transition` / `operation`** — Event の `targetKind` と Runtime から決まる。モデルに聞かない。
6. **`memory.kind`(5) と `subjects` / `state_changes`** — self-change は監査、common-ground は subject 2 件。実質 2 種。
7. **`previousAssessment` / `previousDesire` / `recentExperiences`** — 3 つの「直近」を 1 配列に。
8. **`Observation` の監査 field 群** — model view と audit record を型で分ける。

## 5. フィールド以外の過剰

| 対象 | 現状 | 一般実装 | 提案 |
|---|---|---|---|
| `memory-update` Event | LLM なしで決定済み intent を適用するためだけの Event 種別・専用 Handler・優先順位 | 書込みはサービス呼び出し | Event を廃止し `MemoryWriteService` を直接呼ぶ |
| `concern-due` 一式 | Event + impact LLM + batch/signal 4 table | 定期 consolidation か、Event 直後の派生 | 1 本の consolidate に統合 |
| G3 一式 | `prediction-g3` / `prediction-g3-result` Event + `g3_tasks` + 別 DeepAgent | subagent か Tool 1 つ | `investigate(question)` Tool に畳む（#105 の縮小をさらに） |
| Reflection | 5 target × batch × resolutions / attempts / tool_executions の 4 table | sleep-time 1 job ＋ checkpoint | 1 job・1 audit table |
| Skill | 12 ファイル | 1 system prompt ＋ 数 subagent | 4 に統合（conversation / self-directed / scheduled / reflection） |
| Tool | 28 | 5〜15 | 参照系を `recall` / `self` / `concerns` の 3 に統合 |
| repair / fallback | target 別 salvage、string action 復旧、graph recursion recovery | 汎用 retry 1 本 | 縮小した契約の後に削除 |

## 6. 最小コア契約（案）

```jsonc
// Agent Core（受信時）: 3 field
{
  "feeling": [{"emotion": "curiosity", "intensity": 3}],
  "desire": {"focus": "相手が引っかかった理由", "intention": "verify"},
  "action": { "type": "respond", "content": "...", "recipient": "user" }
}

// Event 後 1 call: 3 root field
{
  "summary": "何が起き、何を選び、どうなったか",
  "changes": {
    "memory": [{ "content": "...", "kind": "episodic", "op": "add|update|merge|fork|delete" }],
    "concern": [{ "focus": "...", "motive": "curiosity", "op": "create|update|merge|fork|delete" }],
    "relationship": "..."
  },
  "expectation": { "expected": "次の発話", "matched": "no" }
}

// 定期 1 call: consolidation
{ "memory": [{ "op": "merge|fork|delete", "target": 1, "content": "..." }],
  "concern": [{ "op": "merge|close", "target": 2 }] }
```

## 7. 優先順位

| 優先 | 変更 | 効果 | 仕様影響 |
|---|---|---|---|
| 1 | `importance` / `retrievalPriority` / `perspective` / `purpose` / `sourceAgentId` / `version` の整理 | Memory の field 11 → 9、書込みロジックと migration が縮む | FR-10、FR-89 |
| 2 | `MotiveKind` と `DesireIntention` の統合 | 19 値 → 6〜7 値。prompt / schema / 評価が同時に縮む | OV-06、OV-11、FR-8 |
| 3 | ConcernProposal の 6 → 3 field | `transition` / `operation` / `explorationMode` / `derivationReason` の分岐が消える | FR-24、FR-69 |
| 4 | AgentCoreInput を model view と runtime に分離 | 14 → 7、ID 漏洩リスクと prompt 構築の分岐が減る | D-04、FR-77 |
| 5 | Self の上限と `dispositionTendency` 削除 | 正規表現による意味切り出しが消える | NFR-22、FR-6 |
| 6 | Memory / Concern の操作を 1 つの `relation` + `status` に集約 | create/update/merge/fork/delete を 2 field で表現 | FR-57、FR-79、FR-73 |
| 7 | `memory-update` Event・`concern-due` 4 table・G3 Event の統合 | 42 → 30 前後 | 複数 |

## 8. 注意点

- 参照実装は「状態を減らす」方向だが、本設計は「一個体として感じられる」ことを目的にしているため、Affect / Concern を完全には落とせない。**落とすのは field と経路であり、概念ではない**。
- `motiveKinds` を単一化すると、複数動機の共存（curiosity + relationship など）は表現できなくなる。最大 2 件に留めるのが妥協点。
- `Mood.levels` の全感情保持をやめる場合、減衰の合成則が変わる。既存 Mood の migration と、評価 scenario の期待値を更新する必要がある。
- `perspective` / `purpose` を落とす場合、既存 Memory の検索・表示で参照している箇所（Debug UI、memory-query）を subjects ベースへ置き換える。
- フィールド削除は既存 `agent_runs.result` JSON と `memory_mutations` の audit に旧形が残る。reader の互換を 1 世代だけ持ち、writer は新形のみにする。
