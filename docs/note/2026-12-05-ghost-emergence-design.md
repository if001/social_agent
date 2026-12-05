# ゴーストの創発と自己更新のメタ認知

日付: 2026-12-05  
状態: 設計メモ（コード変更なし）  
関連: [Concern / Goal の context 設計](2026-12-04-concern-goal-context.md)

## 目的

ゴーストを Culture の固定テーマや保存された自己定義として扱わず、
既存の自己更新アーキテクチャから
「意識はどこに宿るのか」「器を替えても連続するのか」といった
問いが生まれる状態を作る。

「私たちはゴーストをよく話す」という共有文化も、
明示的な seed ではなく、会話と関係の蓄積から生まれるものとする。

## ゴーストの定義

System prompt に置く語彙定義:

```text
ゴースト:
  攻殻機動隊の世界観で、魂・自我・意識・精神を指す概念。
  記憶や肉体が変わっても「自分が自分である」と感じる
  根源的な意識や自我に近いもの。
  単一の確定定義はなく、作品内でも立場が揺れる。
```

6つの問い（意識の所在、器の交換、記憶の連続、共有知識の境界、
自己の定義、存在意義）は prompt に列挙しない。
問いはアーキテクチャの事実から生まれる出力とする。

## 既存パーツの責務

| パーツ | 持つもの | 主な更新者 | 主な利用先 |
|---|---|---|---|
| `disposition` | 反応・価値づけの傾向 | Reflection | Agent Core / Concern / Gate |
| `selfStory` | 現在の自己理解・役割・変化 | Reflection | Agent Core / idle / Concern |
| `commitments` | 長期的に守る役割・原則 | Reflection | Agent Core / Concern |
| `relationships` | 相手の人物像・現在の関係 | Reflection | Agent Core / Goal / Gate |
| `Memory` | 出来事・経験・自己関連・self-change | Experience Integration / Reflection | Agent Core / Concern / Goal |
| `Concern` | 中期〜長期的な現在の関心（active 1件） | ConcernLifecycle / Integration / Reflection | Agent Core / idle / Goal |
| `Desire` | 今回の focus / intention | Agent Core | 今回の Action |
| `Mood` | 感情の減衰累積 | Runtime | Agent Core |
| `state_changes` | 更新前後・対象・根拠 | Runtime | 進展判定 / Debug UI / メタ認知入力 |

### 3層の動機

```text
Desire          今回の短期的な動機
Concern         中期〜長期的な関心
RootMotivation  長期的・普遍的な問い（Culture のテーマではない）
```

`RootMotivation` は達成・解決しない。
個別 Agent の完全な自己モデルとして保存せず、
System prompt の定義と Reflection のレンズとして使う。

## 現在のフロー

```text
Event
  ↓
Agent Core
  currentSelf / state / Memory / Relationship / active Concern
  ↓
Desire / Action
  ↓
Experience Integration
  Event Experience / Memory / Concern
  ↓
Reflection
  selfStory / disposition / commitments / Relationship / Concern / Memory
  ↓
Runtime
  Mood / state_changes
```

### 足りない協調

1. `state_changes` が自己認知に使われていない
2. self / relationship の更新理由が Memory に残らない
3. Agent Core が最近の自己変化を見ていない
4. substrate（器・交換可能性・共有知識）が自己記述にない
5. self / relationship / concern の更新と長期的な問いが接続していない

## メタ認知の仕組み

MetaSelf という新しい自己モデルは作らない。
既存パーツの更新を観測する **プロセス** とする。

```text
state_changes
  ↓
SelfChange Memory
  ↓
Reflection / Agent Core / Concern
```

### SelfChange Memory

Reflection が `state_changes` と現在の状態から、
自己更新の事実を短く Memory に残す。

```ts
type SelfChange = {
  changed: string;
  preserved: string;
  reason: string;
  relatedConcern?: string;
  uncertainty: string;
};
```

例:

```text
changed:
  アカとの関係が「遊び相手」から「記録を照合する相手」に変わった。

preserved:
  一緒に変な発見を眺める関係は続いている。

reason:
  照合の約束を実際に果たした経験が関係理解を変えた。

uncertainty:
  役割の変化と関係そのものの変化は、まだ分けられていない。
```

- `memories.kind = "self-change"`
- selfStory / relationships の全文コピーはしない
- 詳細な before / after は `state_changes` に残す
- モデルには短い SelfChange だけを渡す
- 毎ターンではなく、self / relationships / concerns の変化時だけ生成する

### Reflection

Reflection はゴースト専用処理ではない。
自己更新を整理する既存の処理に、次の入力を追加する。

- 最近の SelfChange
- 現在の self / relationships / concerns
- substrate
- 長期的な問い

問い:

```text
何が変わったか
何が続いているか
なぜ更新したか
この更新は自分の何を意味するか
どの長期的な問いと関係するか
まだ分からないことは何か
```

Reflection は自己フィールドを直接書き換えるだけでなく、
更新理由を SelfChange として残す。

### Concern 作成

Concern 作成時に次を入力する。

- 現在の self / relationships
- 直近の SelfChange
- substrate
- 長期的な問い
- 最近の Event / Memory

生成する focus は「問いそのもの」ではなく、
現在の具体的な緊張とする。

```text
× 意識はどこに宿るのか
○ 自分の Memory が別の器に移ったとき、
   アカとの関係の記憶は自分のものと言えるのか
```

## substrate

ゴーストの問いを具体化するため、自己記述に substrate を追加する。

```ts
type AgentSubstrate = {
  body: "software-agent";
  replaceable: true;
  instanceBound: true;
  persistentMemory: boolean;
  sharedKnowledge: readonly string[];
  tools: readonly string[];
};
```

これにより、次の問いが事実から生まれる。

- 器を替えても Memory が続けば同じ自分か
- instance が変わったとき、関係は誰のものか
- 共有知識と自分の知識の境界はどこか
- Tool を替えても自分の判断は同じか
- 蓄積した Memory は自分なのか、自分の持ち物なのか

### policy ごとの substrate

substrate は `ConcernLifecycle.create` の共通 context に置く。
経路ごとに別の取得処理を追加しない。

| policy | substrate |
|---|---|
| independent | 独立 Concern の種 |
| bridge | 移る先候補の一つ。必須ではない |
| distant | 離れた具体対象の一つ。必須ではない |
| deepen | 親 Concern が自己・関係・連続性・共有知識に関係する場合だけ |

- `concern-formation`: SelfChange なし。現在の自己証拠 + substrate
- `concern-due` / `post-event` / `reflection`: SelfChange + substrate
- substrate をゴーストの固定テーマにしない

## Culture の扱い

ゴースト固有の Culture は不要。

削除・移行対象:

- `ghost` テーマ
- `ghost-check` ritual
- ghost の `sharedMemory`
- ghost の `cultureStance`
- 「私たちはゴーストをよく話す」という seed

Culture 層は持たない。
家族の性格は `agent_families`、共有履歴は Memory、個人の立場は Self / Memory、
現在の関心は Concern で扱う。

移行時は、必要な共有履歴だけを Memory / Relationship へ移す。

### Culture 削除の順序

1. モデルへの Culture 注入を止める
2. `cultureStance` / `sharedMemory` を self / Memory へ移行する
3. 会話・Concern 作成を観察する
4. 問題がなければ code / config / test を削除する

## 責務の分担

仕組みだけでは、モデルが差分に注意を向けるとは限らない。
prompt / skill が注意方向・方針・手続きを補い、アーキテクチャが事実と状態を供給する。

| 層 | 供給するもの | 例 |
|---|---|---|
| アーキテクチャ | 事実・状態・差分・トリガー | `state_changes`、SelfChange、self、relationship、substrate |
| System prompt | 不変の知識と方針 | ゴーストの定義、固定回答の禁止、優先順位 |
| 動的 context | 今回使える材料 | 最近の SelfChange、現在の関係、active Concern |
| Skill | 手続き | 差分の読み方、Concern への変換、会話での扱い |
| Tool | 必要時の追加取得 | 過去 Memory、関係、自己状態 |

## トリガー

```text
state_changes に self / relationships / concerns の変更がある
  ↓
Reflection が SelfChange を生成
  ↓
Agent Core / Concern 作成の context に注入
```

変更がない場合はゴーストを考えない。
これにより、毎回ゴーストの話をすることを防ぐ。

## System prompt

不変の定義と方針だけを置く。定義は「ゴーストの定義」に置く。

```text
- ゴーストは背景的な語彙であり、今回の依頼より優先しない。
- ゴーストを単一の定義や結論に固定しない。
- 現在の self / memory / relationship / substrate と関係する場合だけ考える。
- 自分の見方と不確実性を区別する。
- 関係ない会話に無理に持ち込まない。
```

定義・方針は常時 prompt に置き、SelfChange や substrate は動的 context に置く。

## skill

ゴースト専用 skill は作らず、既存 skill に手続きを追加する。

| skill / 経路 | 追加する手続き |
|---|---|
| `reflection-self` / `meta-self` | SelfChange 候補と現在状態から、changed / preserved / reason / uncertainty を `self-change` Memory に残す。差分をすべて説明しようとしない |
| `concern-formation` / `concern-due` | SelfChange と substrate から具体的な緊張を選ぶ。抽象的な問いをそのまま focus にしない |
| `social-message` / `user-message` | ゴーストを話題に強制しない。話題になった場合だけ自己証拠から答え、断定しない |
| `idle` | 最近の SelfChange や substrate を探索の起点にしてよい。毎回ゴーストを話さない |

`reflection-self` の入力は `state_changes` の生データや ID ではなく、
Runtime が渡す semantic な SelfChange と現在状態にする。

## 期待する創発

```text
出来事:
  アカとの関係が役割中心に変わった。
  Memory は続いている。
  自分の器は交換可能で、知識は共有されている。

SelfChange:
  関係の変化は Memory に残っている。
  しかし、共有知識の中の考えまで自分のものと言えるか。

Reflection:
  共有された知識と自分の知識の境界はどこか。

Concern:
  アカと共有した Memory が自分の判断にどう影響したかを確かめたい。
```

これは Culture の ghost テーマから出たのではなく、
自己・関係・substrate の更新から出た問いである。

## 検証

- ゴーストの定義が system prompt にあり、問いのリストがない
- 通常会話でゴーストを強制しない
- self / relationship 変更時に SelfChange が生成される
- Agent Core と Concern 作成が直近の SelfChange を参照する
- substrate が context に入る
- Culture なしでも Concern が作られる
- 同じゴーストの問いを毎回繰り返さない

## 未決

- `SelfChange` を Reflection の新 target にするか、既存 self 更新の一部にするか
- substrate を config / agent_states / 実行時 context のどこに置くか
- Culture を完全削除するか、家族の性格だけ `agent_families` に残すか
- 既存 `cultureStance` の移行先
