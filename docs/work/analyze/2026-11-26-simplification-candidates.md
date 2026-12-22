# 分析レポート：機能を保ったまま簡素化できる箇所（2026-11-26）

## 対象

| 項目 | 内容 |
|---|---|
| 段階 | design review（読み取り専用） |
| 基準 | `spec/personal-agent-concept-design-restructured-v2.md`、`spec/personal-agent-implementation-design-v2.md`、`spec/prediction-error-design.md`、`docs/D2/REQUIREMENTS.md`、`docs/D2/ARCHITECTURE.md`、`docs/D2/AGENT_MOTIVATION_MODEL.md` |
| 照合した実装 | `src/application/*`、`src/infrastructure/agent/*`、`src/infrastructure/persistence/schema.ts`、`skills/*`、`tests/*` |
| 目的 | 機能を落とさずに、概念・経路・契約・保存の重複を減らす候補を列挙する |

## 1. 現状の規模

| 指標 | 現状 |
|---|---:|
| 一次/二次ドキュメント | 4,553 行（spec 2,850 / docs 1,703） |
| C ID | C-01〜C-71 |
| 要件 | FR-1〜FR-95、NFR-1〜NFR-23、AC-1〜AC-24 |
| DB テーブル | 43 |
| 登録 Tool | 約 27 |
| Skill | 12 |
| 構造化 LLM 出力経路 | 11（Agent Core / Experience Integration 内 5 / G1G2 / G3 / Reflection 内 5 / Observation Gate / Peer Initiation / Concern Impact / Concern Normalization / Conversation Goal / Web Summary） |
| 通常 Interaction の LLM call | 8〜9（内訳: MainAgent 1〜3、Experience Integration 5、G1/G2 1、Goal Composer 0〜1） |
| 内部 Event 種別 | 6（`message-received` / `internal` / `system` / `time` / `external` / `tool-result`）＋ targetKind 5 |
| 最終 Action | 4 種 |

複雑さは「機能が多い」ことより、**同じ機能を複数の名前・保存先・更新タイミングで持っている**ことから来ている。以下の 4 類型に分けて整理する。

1. **概念の重複** — Desire / Concern / Commitment / Conversation Goal / Scheduled Task が近い役割を分担し、境界の説明が仕様の大半を占める。
2. **更新経路の重複** — Mood は Experience Integration と Reflection の両方が書き、Memory は MainAgent・Experience Integration・memory-update Event・Reflection の 4 経路、Concern は 5 経路（create / derive / focus / progress / stale close）から書かれる。
3. **出力契約の分岐** — Action 4 種 × Event 6 種 × addressing 3 種の条件表が、schema・prompt・skill・Runtime 検証・test に重複して存在する。
4. **互換・修復層** — legacy normalizer、`action: string` fallback、graph recursion recovery、relationship-only salvage、旧出力の再解釈など、#087〜#099 の修正履歴がそのまま層になっている。

## 2. 簡素化候補

優先度は「削減効果 × 機能保持の確実さ」。A は仕様判断なしで進めやすく、C は一次資料の改訂が必要。

### A. 出力契約を 3 フィールドへ（最優先）

**現状**: Agent Core は `meaning` / `feeling` / `desire` / `actionType` / `content` / `recipient` / `reason` / `refusalBasis` の 8 フィールドを flat で返し、Runtime が nested Action へ変換する。Action ごとに必須 field が変わり、`meaning` は Debug UI と評価ラベル以外に消費者がいない。

**変更案**:

```json
{
  "feeling": "喜び",
  "desire": "相手が何を求めているか確かめたい",
  "say": "前の案、どこが引っかかった？"
}
```

- `say` が空なら配送なし（`no-external-action`）。idle だけ Runtime が「`say` 必須」を課す。
- `refuse` は「拒否内容を `say` に書いた respond」、`notify-no-execution` は「owner への `say`」として吸収する。
- `actionType` / `content` / `reason` / `refusalBasis` / `recipient` を廃止。配送先は Event から Runtime が解決する（別の相手へ話したい場合だけ Tool）。
- `meaning` を廃止し、Event 後の `summary`（Event Experience）を意味の記録にする。

**保たれる機能**: 感情・欲求・発話・拒否・非発話・宛先選択・監査（`desire` が理由を兼ねる）。

**消えるもの**: flat→nested 変換、Action 別必須 field 検証、`action: string` 復旧、idle の `no-external-action` 拒否（`say` 空チェックに縮退）、4 Action の分岐 test。

**仕様影響**: C-23、FR-12、FR-17〜FR-21、FR-76、FR-92、AC-5。

### B. 感情を単語にし、Mood を決定論的減衰へ

**現状**: `feeling` は 160 字以内の 1 文（説明文で長大）、Mood は 120 字以内の一文。どちらも自由記述のため、「出来事・理由・願望・計画・固有名詞を書くな」という禁止文が spec・prompt・skill に繰り返し現れる。Mood は Experience Integration と Reflection の 2 か所が LLM 判断で書く。

**変更案**:

- `feeling`: `喜び / 悲しみ / 怒り / 驚き / 不安 / 警戒 / 退屈 / 安堵 / 誇り / 好奇 / なし` の語彙＋任意の強度（`弱 / 中 / 強`）。
- `mood`: 直近の Feeling の減衰合成として Runtime が決定論的に算出（例: 強度が時間で半減、閾値未満で消える）。LLM は Mood を書かない。
- `previousAssessment` は「前回の感情語＋時刻」だけになる。

**保たれる機能**: 感情が行動を偏らせる、持続的な気分、時間経過での変化。むしろ「感情が単語なので評価・集計・テストが容易」。

**消えるもの**: 自由記述を制約する禁止文の大半、Mood 用の LLM 判断（Integration 1 call、Reflection の self-mood 分離）、Mood の二重 writer。

**仕様影響**: C-07、C-15、FR-9。

### C. Event 後処理を 1 call に統合

**現状**: Experience Integration は 5 つの独立 call（Event Experience / Memory / Relationship / Mood / Focus Concern）を順に実行し、各 call が schema retry と JSON syntax retry を持つ（最大 10 call）。失敗対象だけ no-op にする salvage もある。

**変更案**: 1 call・最大 3 root field。

```json
{
  "summary": "何が起き、何を選び、どうなったか（1〜2文）",
  "changes": {
    "memory": ["...", "..."],
    "relationship": "...",
    "concern": { "outcome": "progress|satisfied|abandoned", "new": "..." }
  },
  "expectation": {
    "lastMatched": "yes|no|partial|unknown",
    "next": "次の相手の発話への期待（1文）"
  }
}
```

- `summary` は必須、`changes` / `expectation` は任意。
- Runtime が Actor・対象 Concern・根拠 Event を束縛する（現状どおり）。
- Mood は B により不要。Focus Concern は `changes.concern` に統合。

**保たれる機能**: Event 経験の確定、Memory / Relationship / Concern の即時反映、予測の記録、予測誤差の評価。

**消えるもの**: 5 call の順序制御、対象別 salvage、`experience_integrations` の output 分解、option target の失敗分岐。

**仕様影響**: C-55、FR-82、FR-95、NFR-8。

### D. 予測を「追加 call 0」へ

**現状**: G1/G2 が別 call で、(1) g1 3 候補 × 6 field、(2) g2 3 候補 × 6 field、(3) evaluation 6 件 × 12 field、(4) G3 起動判断を返す。normalize 関数が旧 field 名（`aspect` / `description` / `speech_act`）を吸収する。G3 は別 DeepAgent・専用 table・専用 Event・再判断 Loop を持つ。

**変更案**:

- 「次の期待」は C の `expectation.next` に書く（追加 call なし）。
- 「前回期待の評価」は C の `expectation.lastMatched` に書く。MainAgent は入力の `previousExpectation` と今回発話を見て、自分の `feeling` / `desire` で appraisal する。
- G1/G2 の語彙層（g1）と意味層（g2）の分割を廃止。1 つの期待文で十分。
- G3 は MainAgent の Tool（`deepen(question)`）に置き換え、別 Agent / `g3_tasks` / `prediction-g3` / `prediction-g3-result` を廃止。遅延実行が本質なら Tool 側で非同期 job 化する。

**保たれる機能**: 予測、1 ターン遅れの誤差、誤差の appraisal、仮説の深掘り、Memory への影響。

**消えるもの**: G1/G2 harness、prediction 2 テーブル（最新 1 行に縮退）、G3 task / event / DeepAgent、再判断 Loop、priority 制御、予測 Context の組み立て。

**仕様影響**: C-30〜C-42、C-49〜C-52、C-59〜C-62、FR-48〜FR-52、FR-83〜FR-84、ADR-12/13/18。

### E. `memory-update` Event と `Conversation Goal` を廃止

**memory-update**: 実装上、この Event を発行しているのは Reflection だけで、G1/G2 は既に MemoryIntent を返さない（FR-49 / FR-83）。にもかかわらず Event 種別・専用 Handler・優先順位・冪等性・部分 commit 禁止の規定が残る。Reflection から `MemoryWriteService` を直接呼べばよい。

**Conversation Goal**: Desire（今回）・Concern（次の Event 以降）・Commitment（長期）に加えて 4 つ目の目的概念になり、専用 Composer LLM call・`conversations.goal`・`conversation_goal_compositions`・audit を持つ。Goal は「その会話で満たしたいこと」であり、保存済み Desire の連続として表現できる。廃止すれば新規会話ごとの 1 call と 1 テーブル、Gate/Composer の分岐が消える。

**消えるもの**: `memory-update` Event 種別、MemoryUpdateHandler、Event 優先順位の 1 段、Conversation Goal Composer、compositions テーブル、ADR-26 の大部分。

**仕様影響**: C-06、C-59〜C-64、FR-58、FR-61、FR-90、FR-94、FR-76。

### F. Memory のライフサイクルを append-only + supersede へ

**現状**: kind 5 種（episodic / semantic / self-related / self-change / common-ground）ごとに更新可否が異なり、Formation（最大 16 Event batch、cursor、batch table）と Reconciliation（再活性化理由、embedding cluster、anchor 束縛、split、時系列制約、resolutions table）の 2 段階。根拠 Event は候補本文を Hybrid Retrieval して解決する。

**変更案**:

- Memory は**不変**。訂正は「新しい Memory が古い Memory を `supersedes` で参照」する。更新・version・split を廃止。
- kind は `event` / `belief` の 2 種（または自由タグ）。
- 根拠 Event は「その Memory を生成した batch の Event」をそのまま保存。候補本文の再検索で根拠を決めない。
- Formation と Reconciliation を 1 本の定期処理「consolidate」に統合。入力 = 未統合 Event の summary 列、出力 = `{new, merge, supersede}`。LLM には batch 内の局所番号だけ渡す。
- `reflection_resolutions` / `reflection_memory_batches` / `perspective` / `purpose` を廃止。

**保たれる機能**: 経験の保存、検索、訂正、重複統合、複数経験からの一般化、根拠の追跡。

**消えるもの**: kind 別規則表、Reconciliation の候補選定アルゴリズム、anchor、split、version 楽観ロック、根拠解決のための Retrieval。

**仕様影響**: C-10、C-25、FR-56〜FR-58、FR-71〜FR-74、FR-78〜FR-81、NFR-8。

### G. Concern のライフサイクルを 3 操作へ

**現状**: create（formation / idle 例外）、derive（concern-due）、focus、progress、status 変更（Integration / Reflection）、stale close（2 セッション条件）、normalize（legacy）。これを支えるため `concern_reevaluation_batches` / `_batch_memories` / `_signals` / `_signal_sources` の 4 テーブル、impact 判定 LLM、concern-due Event、専用 Debug UI がある。

**変更案**:

- 状態は `active` / `satisfied` / `abandoned` の 3 つ、操作は `create` / `touch` / `close` の 3 つ。`derive` は「新しい Concern を作り、`fromConcernId` を持つ」だけで表現。
- `touch` は Focus したときに `lastTouchedAt` を更新するだけ（Activity を増やさない）。
- 派生判断は C の `changes.concern.new` で Event 後に行う。concern-due Event・impact LLM・batch/signal 4 テーブルを廃止。
- stale close は「最終 touch から N 日」の 1 規則にし、削除ではなく `dormant`（休眠）へ。復活は新しい Concern として扱う。

**保たれる機能**: 気に掛けていることの持続、進展・満足・放棄、派生、幅の形成（exploration domains）、無制限増加の防止。

**消えるもの**: concern-due Event、impact harness、reevaluation 4 テーブル、stale のセッションカウント、normalize 経路。

**仕様影響**: C-06、C-15、FR-24、FR-25、FR-67〜FR-69、FR-95、ADR-7/25。

### H. Action / Event 語彙の縮約

- Action 4 → `say`（空 = 沈黙）。Event ごとの「発話必須 / 沈黙可」は 1 つの policy 表に集約。
- `recipient` 3 種 → Event から解決（返信元 / 既定 channel）。別相手への発話は Tool `say_to_peer`。
- targetKind 5 → 3（`self` / `periodic` / `scheduled`）。`idle` / `concern-formation` / `concern-due` / `reflection` の区別は payload の目的フラグに落とす。
- これにより「idle では no-external-action 不可」「concern-formation は no-external-action」「G3 は notify 不要」といった例外文が policy 1 表に収束する。

**仕様影響**: C-16、C-17、FR-19〜FR-22、FR-39、FR-45、FR-76。

### I. Tool と Skill の面を減らす

**現状**: 参照系だけで `retrieval_search` / `memory_search` / `relationship_search` / `interaction_context_get` / `event_search` / `event_tool_results_get` / `concern_list` / `concern_get` / `concern_history` / `concern_due_focus` / `self_get` がある。Skill は 12 個で、`social-message` と `user-message`、reflection 5 種など重複がある。

**変更案**:

- 参照 Tool を `recall(query, scope)` / `self_get()` / `concerns()` の 3 つに統合。内部の RetrievalService は残してよい（テスト・監査の互換はそちらで担保）。
- Skill を 4 つに統合: `conversation`（human/peer/direct/observed）、`self-directed`（idle/formation/derive）、`scheduled-task`、`reflection`（memory/concern/relationship/self を 1 本）。
- skill を「振る舞い規則の唯一の置き場」にし、spec は概念、REQUIREMENTS は受入条件に限定する。

**効果**: モデル入力の Tool schema と skill catalog が縮み、規則の変更点が 1 か所になる。

### J. 互換・修復層の削除

- `legacy-prediction-normalization.ts`、`memory-evidence-normalization.ts`、`concern-normalization.ts`（+ CLI）は、現行 writer 契約への収束のための一時層。データ migration で旧行を変換し、コードを消す。
- `action: string` fallback、graph recursion recovery、relationship-only salvage、Experience Integration の JSON syntax retry は、A〜C の契約縮小後に大半が不要になる。
- 汎用の「構造化呼び出しヘルパ（N 回 retry + 最終失敗）」1 本に集約し、field 別 salvage を持たない。

**仕様影響**: FR-14〜FR-16、FR-65、NFR-23、AC-24。互換性を設計目標にしない方針（C-19）と整合する。

### K. テーブル 43 → 約 22

| 統合・廃止 | 対象 |
|---|---|
| 廃止 | `concern_reevaluation_batches`、`concern_reevaluation_batch_memories`、`concern_reevaluation_signals`、`concern_reevaluation_signal_sources` |
| 廃止 | `g3_tasks` |
| 統合 | `prediction_records` + `prediction_evaluations` → `expectations`（最新 1 行 + 履歴は任意） |
| 統合 | `reflection_memory_batches` + `reflection_resolutions` → `reflection_attempts` に集約 |
| 廃止 | `conversation_goal_compositions`（Goal 廃止に伴う） |
| 任意 | `memory_mutations` / `state_changes` / `concern_activities` を 1 つの `state_changes` に統合 |
| 任意 | `event_experiences` + `event_projections` を 1 テーブルに（projection は列） |

## 3. ライフサイクルの再設計（本題）

現状は**5 つの時計**が独立に動き、同じ状態を複数の時計が書く。

```text
[Event]  MainAgent → Integration(5 call) → G1/G2 → memory-update → G3 → 再判断
[Event]  concern impact → batch → concern-due → derive
[定期]   idle / concern-formation
[定期]   Reflection(5 target × batch) → memory-update
[時刻]   scheduled-task
```

簡素化後は**2 つの時計**に集約できる。

```text
[Event]
  1. MainAgent（tool loop）
       output = { feeling, desire, say }
  2. commit(say / outbox / audit)
  3. 後処理 1 call
       output = { summary, changes{memory, relationship, concern}, expectation }
       → Memory append / Relationship upsert / Concern create|touch|close / 次回期待の保存

[Periodic（例: 日次）]
  1. consolidate 1 call
       input  = 未統合 Event summary + active Concern + Self
       output = { memories: {new|merge|supersede}, concerns: {merge|close}, self? }
  2. Self / Concern / Relationship / Memory を同一 job で確定
       （対象別 status を持たず、checkpoint だけ進める）

[時刻]
  Scheduled Task → 通常 Event（上と同じ経路）
```

### 状態の持続時間

| 状態 | 持続 | 書き手 | 保存 |
|---|---|---|---|
| Feeling | 1 Event | MainAgent | 保存しない（直近 1 件のみ参照） |
| Desire | 1 Event | MainAgent | 保存しない（`previousDesire` 1 件） |
| Mood | 数 Event | Runtime（Feeling の減衰） | `agent_states.mood`（語＋強度＋時刻） |
| Concern | 数 Event〜長期 | 後処理 1 call / consolidate | `concerns` |
| Relationship | 長期 | 後処理 1 call / consolidate | `agent_states.relationships` |
| Memory | 長期 | 後処理 1 call / consolidate | `memories`（append-only） |
| Prediction | 1 ターン | 後処理 1 call | `expectations` 1 行 |
| Self | 長期 | consolidate のみ | `agent_states` |
| Scheduled Task | 時刻 | Tool | `scheduled_tasks` |

この形にすると、ユーザーが指摘した「機能同士や更新タイミングが複雑に絡む」問題は、**「Event 直後に 1 回」「定期に 1 回」の 2 点だけ**になる。予測誤差はライフサイクルを持たず、「前回期待」と「今回発話」の比較入力に縮退する（それでも appraisal は MainAgent が行うので C-30〜C-32 の意味は保たれる）。

## 4. 削ってはいけない核

- Self の 4 項目（identity / disposition / selfStory / commitments）と、Reflection だけが Self を変える境界。
- Concern を「未解決課題」に限定せず、感情・価値・関係を含む持続的関心として持つこと。
- Memory の検索（vector / keyword / subject / recency）と Agent 所有権の分離。
- 単一 Agent Loop と Tool continuation、commit 後の配送（Outbox）、冪等性・lease・transaction。
- 予測誤差を「感情そのもの」にせず MainAgent が appraisal する構図。
- 「サボる機能はないがサボることはある」を許す状態設計（固定 Behavior を作らない）。
- Background Experience を会話 Memory と混ぜないこと。

## 5. 進め方

| Phase | 変更 | 消える複雑さ | 主な仕様更新 |
|---|---|---|---|
| 1 | A + B + C | Action 分岐、感情の自由記述、Integration 5 call | C-07/C-15/C-23、FR-9/12/17〜21/82/95 |
| 2 | D + E + J | G1/G2、G3、memory-update、互換層 | C-30〜C-42、FR-48〜52、FR-58/61、FR-90/94 |
| 3 | F + G + E(Goal) | Memory 2 段階、Concern 5 経路、会話 Goal | C-06/C-10/C-25、FR-24/25/56〜58/67〜74 |
| 4 | H + I + K | Action/Event 語彙、Tool/Skill 面、テーブル | C-16/C-17、ADR 群 |

Phase 1 だけで通常 Interaction の LLM call は 8〜9 → 3 程度になり、Phase 2 で 2、Phase 3 で状態更新の経路が 2 本になる。

## 6. 注意点

- **一次資料の改訂が必須**。A〜G は C ID / FR の意味を変えるため、実装より先に `spec/` を更新しないと `spec-analyze` が矛盾を検出し続ける。
- **3 フィールド化で失う監査情報**は `desire` と Event Experience に寄せる。`refusalBasis`（personality / system）を残したい場合だけ、Runtime が system 拒否を別判定する（モデル出力に戻さない）。
- **G3 の Tool 化**は「遅延実行・低優先度・user を待たせない」という性質を Tool 側の非同期 job で担保する必要がある。同期 Tool にすると応答が遅くなる。
- **Memory の append-only 化**は DB 容量と retrieval 候補の増加を招く。supersede 済みを検索から外す + consolidate で統合する前提を守る。
- **互換層の削除**は migration が前提。#087〜#099 で追加した正規化は、データ変換後にコードを消す順序にする。
- 既存 test（72 ファイル、約 7,000 行）のうち契約テストの多くは、新しい 3 フィールド契約に置き換わる。数を減らすこと自体を目的にせず、「経路ごとの test」から「不変条件ごとの test」へ寄せる。
