# Concern lifecycle の統合設計メモ（2026-11-30）

## 1. 目的

Concern の作成と終了が複数の経路に散らばっている。作成を `create`、終了を `deactivate` の2つに集約し、呼び出し側は「いつ呼ぶか」だけを担う。

- `create` は大きくてよい。まず既存の作成処理を1箇所に集め、その後に内部を整理する。
- `derive` / `deepen` / `bridge` / `distant` / `concern_propose` / `concern-formation` を、別々の作成経路として残さない。
- 一次ドキュメント（`spec/`）の変更は別途承認を得る。本メモは設計検討の記録であり、正の文書ではない。

## 2. 現状の経路

| 経路 | 起動 | 現在の処理 | 問題 |
|---|---|---|---|
| `concern-formation` | Scheduler 定期 | active 0 のときだけ `ConcernFormationModel` → create | `explorationCandidates` が FormationModel に渡らない。active 1 では Agent Core に入り実質 no-op |
| Experience Integration の deactivate | 各 Event 後 | `FocusConcern` が deactivate → `ConcernFormationModel` → create | 作成経路が別。系譜なし。文化/exploration 候補なし |
| Reflection の deactivate | 定期 Reflection | `ConcernReflector` が deactivate → `ConcernFormationModel` → create | 同上。stale close は inactive のみ |
| `concern-due` | experience batch の impact が `reconsider` | Agent Core が `concern_propose(derive)` → 親 inactive・子 active | `derive` 専用。`explorationMode` は apply で無視。作成経路が別 |
| `concern_propose` | `concern-due` のみ | 候補を返す Tool | `create` は実質不可。Agent Core が作成経路を持つ |
| idle | 定期 | 作成しない | 正しい。`explorationMode` の文章だけが残る |
| `explorationMode` | `ConcernProposal` の field | Debug UI / test が通過させるだけ | 意思決定・focus 生成に未使用。実質 no-op |
| active 0 | 初期化・失敗・stale close 後 | 次の `concern-formation` まで空 | 緊急経路が未定義 |

`exploration-domains.yaml` は Scheduler が `concern-formation` payload に最大8件を入れ、Context Loader が Agent Core の recent view に載せる。しかし `ConcernFormationModel` の入力にはないため、ランダムドメインからの Concern 作成は end-to-end では動いていない。

## 3. 統合方針

### 3.1 公開 interface

```ts
export interface ConcernLifecycle {
  /** Concern を閉じる。閉じるかどうかの判断もここで行う。 */
  deactivate(input: DeactivateInput): Promise<DeactivateResult>;

  /** active 0 の前提で、次の Concern を1件作る。 */
  create(input: CreateConcernInput): Promise<Concern>;
}
```

- `deactivate` は「Concern を閉じる処理」をまとめた単一の入口である。強制 close と review close を別メソッドに分けない。
- `deactivate` は、閉じる判断に必要な入力を引数で受け取る。LLM を呼ぶ必要がなければ呼ばない。データが揃った時点で DB transaction を開始する。LLM 呼び出しの有無・transaction の開始位置は実装判断とする。
- `create` は active の有無を判定しない。呼ばれた時点で active 0 という前提で、1件だけ作る。
- 親 Concern がある場合は `parentConcernId` を渡す。`create` は親を系譜と文脈に使う。
- `create` は `memories` を引数に取らない。Self、Mood、最近の経験、Memory、文化、exploration 候補は内部で取得する。
- `deepen` / `bridge` / `distant` は公開 API に出さない。`create` 内部で focus を選ぶときの方針としてだけ使う。

### 3.2 `deactivate` の入力と処理

```ts
type ConcernCloseReason =
  | "satisfied"    // やり切った
  | "abandoned"    // 見限った
  | "superseded"   // 別の関心へ移った
  | "stagnant"     // 長く続いているが変化・進展がない
  | "bored"        // 退屈・回避・反復
  | "stale"        // 時間ベースの close
  | "reset";

type DeactivateInput = {
  agentId: string;
  trigger: "concern-due" | "concern-formation" | "post-event" | "reflection" | "stale" | "reset" | "manual";
  observation?: Observation;
  experience?: { summary: string; facts: readonly string[] };
  /** reset / stale / manual など、理由が明確な場合に渡す。 */
  explicitReason?: ConcernCloseReason;
  evidenceMemoryIds?: readonly string[];
  /** retryで別のactive Concernを閉じないための期待ID。 */
  concernId?: string;
  /** close Activityの監査用Event/Run。 */
  eventId?: string;
  runId?: string;
};

type DeactivateResult =
  | { closed: false; reason: string }
  | { closed: true; concernId: string; reason: ConcernCloseReason };
```

処理の流れ:

1. 現在の active Concern と、判断に必要な直近の経験・Mood・Memory を読む。
2. `explicitReason` がある場合は、LLM を呼ばずにその理由で閉じる。
3. ない場合は、`ConcernReviewer`（LLM または決定論）で `keep | close` を判断する。
4. `close` の場合、データが揃った時点で transaction を開始し、`inactive` と `ConcernActivity` を確定する。
5. `closed` を返す。呼び出し側は `closed` のときだけ `create` を呼ぶ。

- 「強制 close」と「review close」を分けない。`explicitReason` の有無で LLM を省略するだけ。
- review を DB transaction の中で呼ぶか外で呼ぶかは実装判断。データが揃ってから transaction を開始する。
- 二重判定を避けるため、Reflection の Concern Reflector が close を決める場合は、`deactivate` の review と重ならないように呼び出し側を整理する（Reflection は `explicitReason` を渡す、または review を `deactivate` に寄せる）。

#### review に渡すシグナル

`deactivate` は「長く続いている」「変化がない」「退屈」で閉じられるように、Runtime が決定論的に集めたシグナルを `ConcernReviewer` に渡す。

- `activeForDays` / `createdAt`
- `lastProgressAt` / `progressCount` / `focusCountSinceProgress`
- `recentFeelings`: `boredom`、`frustration`、`restlessness` などの反復
- `recentDesires`: `avoid`、`rest`、`play` などの反復
- `recentFailures` / `sameApproachRepeats`
- `newMemoryCount` / `sameThemeRepeats`
- `commitmentFlag`: Commitments に紐づく Concern は閉じない
- `lastReviewAt` / `reviewCount`

#### 現状の計測状況

シグナルは「すでに review 用に計測されている」わけではない。生データの多くは既存テーブルにあるが、`ConcernContextLoader` で集計する実装が新しく必要になる。

| シグナル | 既存の生データ | 現状 |
|---|---|---|
| `activeForDays` / `createdAt` | `concerns.created_at` | 取得可能。review 用の集計は未実装 |
| `lastProgressAt` / `progressCount` | `concern_activities` の `progressed` | 取得可能。集計は未実装 |
| `focusCountSinceProgress` | `concern_activities` の `focused` / `presented` | 取得可能。集計は未実装 |
| `boredom` / `frustration` / `restlessness` | `EmotionCodes` に `boredom` がある。Mood と `agent_runs.result` の Feeling | `boredom` は既存。review 用の反復集計は未実装 |
| `avoid` / `rest` / `play` | `DesireIntention` に存在。current / previous Desire は Context Loader が読む | 取得可能。反復集計は未実装 |
| `recentFailures` / `sameApproachRepeats` | `tool_executions` / action results | 取得可能。同一 approach の判定は未実装 |
| `newMemoryCount` / `sameThemeRepeats` | `memories` の `occurred_at` / `content` | 取得可能。テーマ反復の判定は未実装 |
| `commitmentFlag` | `Self.commitments` | Concern との構造的な紐付けがない。判定方法を決める必要 |
| `lastReviewAt` / `reviewCount` | `concern_activities` の `presented` / `reviewed` | 取得可能。集計は未実装 |

review の prompt の方針:

- `activeForDays` が長く、`focusCountSinceProgress` が多く、`progressChanged` が続かないなら close。
- `boredom` / `avoid` / `rest` が反復し、同じ方法の失敗や同じテーマの反復があるなら close。
- 進展がある、Commitments に紐づく、明確な次の一手があるなら keep。
- 単発の一時的な Feeling だけでは close しない。
- close の理由は `stagnant` / `bored` / `satisfied` / `abandoned` / `superseded` / `stale` から選ぶ。
- `deactivate` はこの理由を返し、呼び出し側が `create` の `previousCloseReason` に渡す。

### 3.3 `create` の入力と処理

`create` の入力と処理は 3.4 にまとめる。

### 3.4 `create` の具体的な処理

`create` は「次の1件を作る」生成処理である。`concern-due` の再検討・派生、`deepen` / `bridge` / `distant`、文化、exploration は、すべてこの中で扱う。

#### 入力

`create` の引数は、作成判断に必要な文脈だけにする。

```ts
type CreateConcernInput = {
  agentId: string;
  parentConcernId?: string;     // deactivate 済みの親
  previousCloseReason?: ConcernCloseReason; // deactivate が返した理由
  trigger: "concern-formation" | "concern-due" | "post-event" | "reflection";
  observation?: Observation;
  experience?: { summary: string; facts: readonly string[] };
  currentDesire?: AgentDesire;
  /** create Activityの監査用Event/Run。 */
  eventId?: string;
  runId?: string;
  reflectionId?: string;
  now: string;
};
```

- `memories`、`self`、`mood`、`culture`、`explorationCandidates` は引数にしない。内部で取得する。
- `parentConcernId` は系譜と文脈に使う。active の判定はしない。
- `create` は呼ばれた時点で active 0 という前提で、1件だけ作る。
- `create` は親を閉じない。親は呼び出し側が `deactivate` 済みである。

#### 内部処理

1. `parentConcernId` があれば親 Concern を読む（focus / motiveKinds を文脈に）。
2. `ConcernContextLoader` から Self、Mood、最近の経験、currentDesire を読む。
3. 検索 query を組み立てる。
   - 親の focus
   - experience の summary
   - currentDesire の focus
   - 文化テーマ
   - 直近の Observation
4. `retrieveMemories` で Memory を取得する（文化の seed を含む）。
5. 文化 view と exploration 候補を読む。
6. `ConcernGenerator`（1つのLLM）に候補プールを渡し、focus / motiveKinds を決める。
7. active Concern を1件保存し、`ConcernActivity` を書く。

```ts
async function create(input: CreateConcernInput): Promise<Concern> {
  const parent = input.parentConcernId === undefined
    ? undefined
    : await loader.loadParent(input.agentId, input.parentConcernId);

  const context = {
    self: await loader.loadSelf(input.agentId),
    mood: await loader.loadMood(input.agentId),
    recentExperiences: await loader.loadRecentExperiences(input.agentId),
    currentDesire: input.currentDesire,
    parent: parent === undefined ? undefined : {
      focus: parent.focus,
      motiveKinds: parent.motiveKinds
    }
  };
  const culture = await loader.loadCulture(input.agentId);
  const explorationCandidates = await loader.loadExplorationCandidates(input.agentId);
  const query = buildConcernQuery({ parent, experience: input.experience, desire: input.currentDesire, culture, observation: input.observation });
  const memories = await loader.retrieveMemories({ agentId: input.agentId, query, limit: 8 });

  const candidate = await generator.generate({
    ...context,
    memories,
    culture,
    explorationCandidates,
    trigger: input.trigger
  });

  return repository.insertActiveConcern({
    agentId: input.agentId,
    focus: candidate.focus,
    motiveKinds: candidate.motiveKinds,
    fromConcernId: parent?.id,
    activity: {
      kind: parent === undefined ? "created" : "derived",
      reason: candidate.reason
    }
  });
}
```

#### 生成器の方針

- `parent` がある場合、focus は次のいずれかへ具体化する。
  - 親の下位問い・検証方法・具体例（deepen）
  - 親から性質を一つ抽象化し、共有する別領域（bridge）
  - 親から離れた具体対象（distant）
- `parent` がない場合、Self / Mood / Desire / Memory / 文化 / exploration から独立した1件を作る。
- `deepen` / `bridge` / `distant` は生成器の内部方針であり、公開 field にはしない。監査に残す場合だけ optional な `direction` を生成器の出力に持たせる。
- 文化は `culture` view を候補索引にし、根拠は文化 Memory / stance に求める（ハイブリッド）。根拠がないテーマは focus にしない。
- `currentDesire` は短期的な欲求として扱う。持続性・Memory / 文化 / 経験の根拠がある場合だけ focus の候補にする。
- `create` は `keep` を返さない。作れない場合は失敗し、呼び出し側が active 0 を受容するか、`concern-formation` の緊急経路で戻す。

#### 方針の選択（create 内部の分岐）

`create` は最初に `CreationPolicy` を選ぶ。ここが「今回どの方針で Concern を作るか」の分岐である。

```ts
type CreationPolicy = "independent" | "deepen" | "bridge" | "distant";
```

`selectPolicy` の入力:

- `parent` の有無
- `previousCloseReason`
- `experience` / `recentExperiences`
- `currentDesire`
- `memories`
- `culture`
- `explorationCandidates`

判断の基本:

| 条件 | policy |
|---|---|
| `parent` がない | `independent` |
| `previousCloseReason` が `stagnant` / `bored` / `stale` / `abandoned` | `distant`（性質の共有があれば `bridge`） |
| `previousCloseReason` が `satisfied` | `independent` または `distant` |
| `experience` が親の下位問い・失敗・詳細 | `deepen` |
| `culture` / `exploration` が親と性質を共有 | `bridge` |
| それ以外 | `deepen` |

- 通常経路は **2回の LLM 呼び出し**とする。
  1. `selectPolicy` が `{ policy, reason }` を返す。
  2. `generateWithPolicy` が policy に応じて `{ focus, motiveKinds, reason, evidenceMemoryIds? }` を返す。
- `policy` は `create` の内部でのみ使う。外へ出さない。監査用に `ConcernActivity` へ記録してよい。
- policy と focus が食い違ってもエラーにしない。policy は方針、focus は結果であり、`create` 内で閉じる。
- 決定論的に policy を決めるのは **emergency フォールバックだけ**。通常経路では決定論的に policy を決めない。
- `selectPolicy` は小さな LLM 呼び出しでよい。`generateWithPolicy` は policy ごとの prompt を持つ。
- `policy` に応じて生成器の prompt を変える。
  - `deepen`: 親の未解決の下位問い・検証方法・具体例。
  - `bridge`: 親から性質を一つ抽象化し、共有する別領域の具体対象。
  - `distant`: 親から離れた具体対象。exploration / culture を使う。
  - `independent`: 親なし。Self / Mood / Desire / Memory / 文化 / exploration。
- `policy` は公開 field にしない。`ConcernActivity` に optional な `direction` として残す。

#### ゴースト形成の成立条件

文化ベースの「ゴースト」Concern は、次の流れで形成され得る。

1. 数学の Concern が `deactivate` の review で `stagnant` / `bored` と判定され、閉じる。
2. `create` が `previousCloseReason` を見て `distant`（又は `bridge`）を選ぶ。
3. `create` が culture view（`ghost` テーマ）と文化 Memory（`ghost` の sharedMemory / stance）を取得する。
4. 生成器が、Memory / stance / 最近の経験に根拠がある `ghost` を focus に選ぶ。

成立のためには次が必要。

- `cultureModelView` に `ghost` の label / question が入っている。
- `create` の Memory 検索 query に文化テーマが含まれ、`ghost` の seed Memory が取得できる。
- `previousCloseReason` が `stagnant` / `bored` のとき、policy が `distant` / `bridge` になる。
- 生成器の prompt が「文化テーマは候補索引であり、Memory / stance / 経験の根拠がないテーマを focus にしない」と明示している。

現状は culture の seed と view はあるが、`create` 自体が未実装なので、この流れはまだ動いていない。実装後は、`distant` の評価 scenario で「数学 → ゴースト」を確認する。

#### concern-formation の内部処理の統合

現在の `concern-formation` の内部処理を確認した結果は次のとおり。

- `ConcernFormationModel.form` は `self` / `mood` / `experience` / `memories` / `previousConcern?` を受け取り、1件の `focus` / `motiveKinds` を返す。
- prompt は「現在の関心が終わった後に、Self / Mood / 今回の経験 / Memory から自然に残る対象を選ぶ」であり、**次の関心の形成**を行う。
- runtime の `concern-formation` 分岐は active 0 のときだけ `form` を呼び、`previousConcern` を渡していない。
- したがって、現在の `ConcernFormationModel` には「既存Concernを keep するか close するか」の判定はない。それは `FocusConcern` / Reflection / concern-due が別々に行っている。

統合の考え方:

- **閉じるか**は `deactivate` の LLM review に集約する。
- **次をどう作るか**は `create` の generator に集約する。
- `create` の generator 入力は、旧 `ConcernFormationInput` を包含する。
  - `self` / `mood` / `experience` / `memories` / `previousConcern` は、`create` では `self` / `mood` / `experience` / 取得した `memories` / `parent` に対応する。
  - 追加で `parentConcernId`、`previousCloseReason`、`culture`、`explorationCandidates`、`currentDesire` を持つ。
- `CreationPolicy` の `independent` が「parent なしの旧 formation」に相当する。
- `deepen` / `bridge` / `distant` が「parent ありの formation」に相当する。旧 `ConcernFormationModel` は parent を明示的な policy として扱っていなかったが、処理内容は「前の関心を踏まえて次の focus を選ぶ」で似ている。
- 旧 `ConcernFormationModel` は独立したモデルとして残さず、`ConcernGenerator` に統合する。`concern-formation` Event は active 0 の `create(policy=independent)` の trigger に限定する。
- 旧 `concern-formation` の「既存Concernの再検討」に相当する処理は、`deactivate`（keep/close）と `create`（次の形成）に分かれる。`concern-formation` Event 自身は再検討しない。

#### concern-due との関係

`concern-due` は「現在の Concern を閉じるか」を `deactivate` に任せる review trigger にする。

1. `concern-due` が experience batch を文脈に `deactivate` を呼ぶ。
2. `closed` なら `create({ parentConcernId, experience, trigger: "concern-due" })` を呼ぶ。
3. `derive` という別 operation は持たない。`parentConcernId` が系譜を作る。
4. `deepen` / `bridge` / `distant` は `concern-due` の field ではなく、`create` の生成器の内部方針になる。

### 3.5 トリガー

トリガーは現状の Event を維持する。作成処理は `create`、終了処理は `deactivate` に集約する。

| トリガー | 呼ぶもの | 備考 |
|---|---|---|
| `concern-formation`（定期） | `create`（active 0 の緊急回避） | Event は残す。active 1 のときは何もしない。`explorationCandidates` は loader が create 内部で読む |
| `concern-due`（experience batch） | `deactivate` → `closed` なら `create(parentConcernId)` | review trigger。derive という別 operation は持たない |
| Experience Integration の deactivate | `deactivate` → `closed` なら `create(parentConcernId)` | 各 Event 後 |
| Reflection の deactivate | `deactivate` → `closed` なら `create(parentConcernId)` | 定期 Reflection |
| stale close / reset | `deactivate(explicitReason)` | 後続は次の create / emergency |
| 強制終了・エラー | `create(trigger: "concern-formation")` | active 0 の緊急回避 |
| Agent Core | Concern を作成しない | `concern_propose` は削除。Desire は create の文脈 |

## 4. 統合・削除するもの

| 現在 | 統合後 |
|---|---|
| `derive` operation | `deactivate` → `create(parentConcernId)` |
| `deepen` / `bridge` / `distant` | `create` の生成器内部の方針。公開 field / mode から削除 |
| `concern_propose` Tool | 削除。Agent Core は Concern を作成しない。Desire は create の文脈 |
| `concern-formation` Event | 残す。active 0 の緊急 create trigger |
| `concern-due` Event | 残す。deactivate review trigger。experience batch は deactivate / create の文脈 |
| `ConcernFormationModel` | `ConcernGenerator` に統合（create 内部） |
| `ConcernImpactModel` / `ConcernReevaluation` / batch / signal | `deactivate` の review、または review を起動する prefilter に縮小 |
| `explorationMode` field | 削除。必要なら create 内部の metadata |
| `applyProposals` の create / derive | `create` / `deactivate` |
| `concern-formation` / `concern-due` skill | trigger ごとに残してよいが、作成・終了の指示は create / deactivate に寄せる |

## 5. 永続化と DI

- `ConcernLifecycle`（application）に `ConcernRepository`（transaction / load / commit）、`ConcernContextLoader`、`ConcernReviewer`、`ConcernGenerator` を DI する。
- pure な `deactivateConcern` / `createConcern` は DB を知らない関数として残し、unit test する。
- `deactivate` / `create` の内部で transaction を張る。LLM を transaction の中で呼ぶか外で呼ぶかは実装判断。
- one-active は repository と DB の partial unique index で守る。
- `create` は取得した Memory を保存しない。保存するのは新しい Concern と Activity だけ。

## 6. active 0 の扱い

- active 0 は許容する。`deactivate` と `create` を同一 transaction にする必要はない。
- 通常は `deactivate` → `create` の順に呼ぶ。間の active 0 は一時的な状態とする。
- `create` が失敗した場合は active 0 のままになり得る。次の `concern-formation`（active 0 の緊急 trigger）で1件作る。
- `commitCloseAndCreate` は作らない。
- `concern-formation` の緊急経路は、文化テーマ → exploration 候補 → 汎用フォールバックの順で、決定論的に1件作る。`origin: "emergency"` を監査に残す。

## 7. 文化の扱い（未決）

- **A. 直接文化**: `create` が文化テーマを直接 focus にする。単純だが、設定が焦点を決める。
- **B. Memory のみ**: 文化は `common-ground` / `self-related` Memory。`create` は取得した Memory だけを見る。経験に忠実だが、検索で拾われない可能性。
- **C. ハイブリッド（推奨）**: 文化 view を候補索引として渡し、根拠は文化 Memory / stance に求める。検索の取りこぼしを防ぎつつ、設定だけで焦点を決めない。

`create` が Memory を内部取得するなら、文化 view も内部で `loadCulture` する。引数にはしない。

#### 文化の置き場所（決定）

- 文化は family-level の固定設定（例: ゴーストがあると信じている）。`create` は culture view を直接入力する。
- 個体の stance は Self の `cultureStance` として DB に保存する。`disposition` / `identity` の一般記述とは別に、family 文化のテーマごとの向きを持つ。
  - `cultureStance`: `{ themeId, stance }` の配列（最大4）。
  - `disposition`: 一般的な価値・意味づけ。
  - `identity`: 自分が誰であるか。
  - `cultureStance`: 文化テーマに限定した個体の向き。`disposition` / `identity` を補完する。
- 既存の aka / shiro は稼働中なので migration が必要。
  1. `agent_states.culture_stance`（jsonb, default `[]`）を追加する。
  2. `PersistedSelfSchema` に `cultureStance` を追加し、Context Loader が読む。
  3. 既存 agent は `config/culture/<family>.yaml` の `stances` から backfill する。空のときだけ書き、非空は上書きしない。aka / shiro の `memory` テキストを stance として移す。
  4. 新規 agent は `initializeAgent` で config から seed する。
  5. Reflection は `culture_stance` を preserve する。初期は model-facing の Self writer に含めず、LLM が落とさないようにする。
  6. 既存の `self-related` Memory seed は残す。重複が問題なら後で seed を止める。
- Phase 2 で Reflection から stance を更新可能にするか決める。`cultureStance` を `SelfSchema` に含める場合は、Reflection の出力と preservation の test が必要。
- `create` は culture view（config）と Self の `cultureStance` を読み、stance / 経験に照らして focus を選ぶ。

## 8. 決定事項と残る未決## 8. 決定事項と残る未決## 8. 決定事項と残る未決## 8. 決定事項と残る未決

### 決定事項

- `deactivate` の review は LLM で行う。
- `concern-formation` は active 0 の緊急 create trigger とする。
- `concern-due` は deactivate review trigger とし、derive という別 operation を持たない。
- `deepen` / `bridge` / `distant` は `create` の生成器内部の方針とし、公開 API / schema / Event に出さない。
- `concern_propose` は削除し、Agent Core は Concern を作成しない。Desire は create の文脈に含める。
- active 0 は許容し、`deactivate` と `create` を同一 transaction にしない。
- `create` は親を閉じない。`concern-due` は `deactivate` → `create` の順に呼ぶ。
- `deactivate` の review は、継続期間・進展なし・退屈・反復をシグナルとして受け取り、`stagnant` / `bored` / `stale` で閉じられる。
- `create` は内部で `CreationPolicy`（independent / deepen / bridge / distant）を選び、policy に応じて focus を生成する。
- 通常の policy 決定は `selectPolicy` と `generateWithPolicy` の2回の LLM 呼び出しとする。決定論的に policy を決めるのは emergency のみ。
- 文化は family-level の直接入力とする。個体の stance は Self の `cultureStance` として DB に保存し、migration で aka / shiro を backfill する。

### 残る未決

- `create` の生成器が `direction` を監査 metadata として残すか。
- `deactivate` の review シグナルの閾値と prompt の具体値（シグナル自体は 3.2 に定義）。
- `concern-due` の experience batch と `create` の `experience` の受け渡し方法。
- 既存の Concern / Activity / Event の migration。旧 API との互換性は設計目標にしない。

## 9. 次の作業

1. `ConcernLifecycle` / `DeactivateInput` / `DeactivateResult` / `CreateConcernInput` の型を定義する。
2. `ConcernContextLoader` / `ConcernReviewer` / `ConcernGenerator` の port を定義する。
3. `deactivate` / `create` を実装し、既存の Experience Integration / Reflection / concern-formation / concern-due を移行する。
4. `concern_propose` / `derive` / `explorationMode` / `ConcernFormationModel` の統合・削除を行う。
5. 文化の扱いを決め、`create` の入力に反映する。
6. test: one-active、deactivate → create、active 0 emergency、文化の根拠、`deepen` / `bridge` / `distant` の内部方針、生成失敗時の rollback。

### 3.6 Concern の書き込み境界（#138）

- 通常 Event commit は `concerns` を書かない。`AgentStateRepository.update` は `concerns` field を拒否する。
- `ConcernRepository.replace`（完全な一覧の materialization）は初期化 / reset / 明示的 migration に限定する。
- Experience Integration の progress、Reflection の upsert、Concern normalization は、変更対象の Concern だけを `upsert` する。
- `upsert` は active → inactive を拒否し、close は `ConcernLifecycle.deactivate` に限定する。
- active Concern 1件の read-only snapshot は、Agent Core の入力・監査・Experience Integration の focus として残す。
