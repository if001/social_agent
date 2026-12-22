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
```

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
5. self / relationship / concern の更新が自己認識へ接続していない

## メタ認知の仕組み

MetaSelf という新しい自己モデルは作らない。
既存パーツの更新を観測する **プロセス** とする。

```text
state_changes
  ↓
self_changes / self_change_records
  ↓
Reflection / Agent Core / Concern
```

### SelfChange

Reflection が `state_changes` と現在の状態から、
自己更新の事実を短く `self_changes` / `self_change_records` に残す。

```ts
type SelfChange = {
  changed: string;
  preserved: string;
  reason: string;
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

- `self_changes` が意味の正本
- `self_change_records` が変更明細
- selfStory / relationships の全文コピーはしない
- Agent Run の before / after は `state_changes` に残す
- Reflection の before / after は `self_change_records` に残す
- モデルには短い SelfChange だけを渡す
- 毎ターンではなく、self / relationships / concerns の変化時だけ生成する

### Reflection

Reflection はゴースト専用処理ではない。
自己更新を整理する既存の処理に、次の入力を追加する。

- 最近の SelfChange
- 現在の self / relationships / concerns
- substrate

問い:

```text
何が変わったか
何が続いているか
なぜ更新したか
この更新は自分の何を意味するか
まだ分からないことは何か
```

Reflection は自己フィールドを直接書き換えるだけでなく、
更新理由を SelfChange として残す。

### Concern 作成

Concern 作成時に次を入力する。

- 現在の self / relationships
- 直近の SelfChange
- substrate
- 最近の Event / Memory

生成する focus は「問いそのもの」ではなく、
現在の具体的な緊張とする。

focus は関心を向ける具体的な対象であり、
検証・調査・理解という行為、手順、日時、採点方法、結果は含めない。
どのような関心を向けるかは motiveKinds で表す。

motiveKinds は先頭を主motiveとする。
curiosity を既定値にせず、既存の仮説・検証・合意・関係・約束がある場合は
verification / relationship / commitment などを優先する。
mood.curiosity が高くても、それだけで curiosity を選ばない。
初見で意味が分かる1文（80〜160文字程度）とし、
会話内の略語・造語・引用語は説明なしに使わない。

```text
× 意識はどこに宿るのか
○ 自分の Memory が別の器に移ったとき、
   アカとの関係の記憶は自分のものと言えるのか
```

## substrate

`AgentSubstrate` は、自己・Memory・Relationship がその上で動いている
**運用上の存在条件**を表す。自己やRelationshipの内容ではない。

```ts
type Replacement = "replaceable" | "fixed" | "unknown";
type Persistence = "durable" | "session-only" | "unknown";
type Portability = "portable" | "fixed" | "unknown";

type AgentSubstrate = {
  embodiment: "software-agent";

  body: {
    form: "software-process";
    replacement: Replacement;
  };

  model: {
    form: "llm";
    replacement: Replacement;
  };

  memory: {
    store: "postgres";
    scope: "agent-private";
    persistence: Persistence;
    portability: Portability;
  };

  knowledge: {
    memory: "agent-private";
    conversation: "exchange";
    web: "shared-archive" | "agent-private" | "unavailable";
  };

  tools: {
    replacement: Replacement;
    available: readonly string[];
  };
};
```

### 意味

- `body`: 自分の器。現在はソフトウェアプロセス
- `model`: 推論を行うModel。交換可能性だけを持つ
- `memory`: Memoryの保存先・所有範囲・永続性・可搬性
- `knowledge`: 何が私的で、何が交換で、何が共有か
- `tools`: Toolの交換可能性と、現在利用できる能力

### 知識の境界

現在のAgentでは、知識の扱いが3つに分かれる。

```text
Agent Memory:
  agent-private
  他のAgentのMemoryは直接読めない

会話:
  exchange
  メッセージとして交換する。相手のMemoryを直接共有しない

Web記事:
  shared-archive
  web_snapshots はAgentごとに独立せず、
  他のbotが取得した記事も参照できる
```

したがって、substrate は `sharedKnowledge` の内容を直接持たない。
持つのは**共有の方式**である。

### Agent capabilities

substrate は Tool 能力だけでなく、Agent として実行できることも持つ。
値は環境変数・config から合成する。

- idle を実行する間隔
- Scheduled Task はユーザーから明示された時だけ作成
- Scheduled Task の実行・取消・変更
- 会話の最大ターン数
- burst 回数とクールダウン
- 返信間隔
- 会話を再開できる TTL
- 途中の会話への返答
- テキスト出力・能動的なチャンネル発話

reflection / concern-due / concern-formation は能力に含めない。
これらは Agent が任意に実行するものではなく、Runtime の maintenance である。

### 静的 / 動的

静的:

- embodiment
- body.form / replacement
- model.form / replacement
- memory.store / scope / persistence / portability
- knowledge.memory / conversation / web
- tools.replacement

動的:

- `tools.available`
  - 現在のToolRegistryから能力カテゴリを合成する
  - 例: `memory`, `web`, `file`, `schedule`, `peer-message`

`model` は `.env` で決まるため動的値にしない。
`runtime.form`、`instance` の状態、`knowledge.web` の一時的な可用性は持たない。
Webサービス障害はTool失敗として扱い、substrateの共有方式とは分ける。

### 設定とLLM入力

設定・DBでは enum / structured のまま保持する。

```yaml
substrate:
  embodiment: software-agent
  body:
    form: software-process
    replacement: replaceable
  model:
    form: llm
    replacement: replaceable
  memory:
    store: postgres
    scope: agent-private
    persistence: durable
    portability: portable
  knowledge:
    memory: agent-private
    conversation: exchange
    web: shared-archive
  tools:
    replacement: replaceable
```

LLMへは、structured値を**自然言語の文に埋め込む**。
enumをすべて別の言葉へ決定論的に置換するのではなく、
値の意味が読める範囲で文へ埋め込む。

```text
私の器は software-process で、replacement は replaceable。
Modelは llm で、replacement は replaceable。
Memoryは postgres に agent-private として保存され、
persistence は durable、portability は portable。
知識は memory=agent-private、conversation=exchange、web=shared-archive。
現在使える能力は memory、web、file、schedule、peer-message。
```

このviewは保存の正本ではない。
structured な `AgentSubstrate` が正本で、LLM向けviewは派生である。

### 実装との対応

`buildAgentSubstrate` は静的な `StaticSubstrateProfile` と
Runtime の Tool 名から `AgentSubstrate` を構築する。

LLMへは `substrateView()` が structured の値を文へ埋め込んだ
`SubstrateView` を渡す。`AgentSubstrate` 自体はモデルへ渡さない。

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

Culture 層は完全に削除した。

- `config/culture`
- `CultureFile` / `CultureModelView`
- `cultureStance` と `agent_states.culture_stance`
- Culture Memory seed / migration script
- Gate / Goal / Concern の Culture 入力
- Culture 関連 test

家族の性格は `agent_families`、共有履歴は Memory、個人の立場は Self / Memory、
現在の関心は Concern で扱う。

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
| `reflection-self` / `meta-self` | SelfChange 候補と現在状態から、changed / preserved / reason / uncertainty を `self_changes` / `self_change_records` に残す。差分をすべて説明しようとしない |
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

- substrate の静的プロファイルを config / agents.config のどちらに置くか
- `tools.available` の能力カテゴリをどこで定義するか
- `knowledge.web` の共有範囲を環境ごとにどう表現するか
