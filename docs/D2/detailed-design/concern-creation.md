# Concern作成の詳細設計

- DD-04（FR-121, FR-122, FR-27, FR-28, FR-68, FR-97, FR-131）：active 0のConcernを作るContext、二段階のpolicyとfocus生成、探索候補、保存済み記事seed、監査保存を定める。

## 要件との関係

- FR-121、FR-122：`ConcernLifecycle.create`の前提、2回のLLM呼び出し、policyとfocus
- FR-27、FR-28：`bridge` / `distant`の具体性、探索領域カタログ
- FR-68：`concern-formation`の緊急create
- FR-97：`PersonKnowingProfile`の重みとsubject選択
- FR-131：保存済みWeb記事seed

## 1. 責務と境界

`ConcernLifecycle.create`は次の前提で動く。

- ConcernはAgentごとにactive 1件まで。呼び出し側がactive 0を保証する。
- create自身はactiveの有無を判定しない。one-activeはDB制約が最終的に守る。
- parentがある場合は、呼び出し側が先にparentをinactiveにしている。createはparentを閉じない。
- `idle`はcreateを呼ばない。作成契機は`concern-formation`、`concern-due`、通常Event後のdeactivate、Reflection後のdeactivateである。

成功時は、新しいactive Concernと作成Activityを同じtransactionで保存する。

## 2. 実行順

1. `parentConcernId`があればparentを読み込む。parentが存在しなければ失敗する。
2. `loadContext`で作成入力を組み立てる。
3. `selectPolicy`が`{ policy, reason }`を返す。
4. policyに応じて、任意で保存済みWeb記事を1件選ぶ。
5. `generateWithPolicy`が`{ focus, motiveKinds, reason }`を返す。
6. 検証済みのcandidateを保存する。policyとfocusが食い違ってもエラーにしない。

LLM呼び出しは`selectPolicy` → `generateWithPolicy`の順を守り、1回にまとめない。`concern-formation`でも、この2回のLLM呼び出しを行う。

## 3. Context

`loadContext`は現在のDBと入力から次を集める。

| 入力 | 内容と上限 |
|---|---|
| `self` | 自分のperson_model aspects |
| `otherPersonModels` | 対象subjectの相手理解。最大8件 |
| `concernFocusContext` | 対象subjectのprofile、basicGaps、正規化済みweights |
| `recentExperiences` | 直近のEvent Experience。最大4件 |
| `currentDesire` | 入力値。なければ最新Run結果のDesire |
| `emotionEpisodes` | active / residualのview。最大12件 |
| `memories` | 関連Memory。最大8件。Runtimeが渡した`contextMemories`を先に含め、検索結果と直近Memoryで補う |
| `selfChange` | 最新のSelfChange。`concern-formation`では渡さない。本文は最大1,200文字 |
| `substrate` | structured profileと利用可能Toolから作る自然言語view |
| `parent` / `parentDetails` | 親のfocus・motiveKinds、直近Activity 10件、根拠Memory最大5件 |
| `observation` | 今回のEvent observationのsummary、facts。任意 |
| `experience` | 今回確定したExperienceのsummary、facts。任意 |
| `trigger` | `concern-formation` / `concern-due` / `post-event` / `reflection`。作成契機としてpolicyとgenerationの入力に使う |
| `explorationCandidates` | 探索領域カタログからランダムな最大8件 |
| `explorationCandidateDetails` | 候補のlabel、description、source |
| `seenArticle` | policy選択後に任意で選ぶ保存済み記事1件 |

### 3.1 subjectとprofile

- eventIdがある作成では、Eventに非selfのsubjectがあればsubject_idをUTF-16 code unit順に並べた先頭を使う。
- eventIdがある作成でEventにsubjectがなければ`user-main`を使う。
- eventIdがある作成でEventのsubjectがselfだけならprofileを付けない。
- eventIdがない作成では`user-main`を使う。
- profileのsubjectIdと不足項目は、モデル向け入力からsubjectIdを除いて渡す。

`concernFocusContext`は[person-knowing.md](person-knowing.md)のPersonKnowingProfileを使う。基本情報、話題の広さ、話題の深さ、人物モデルの不足度を正規化し、`basic` / `breadth` / `depth` / `personModel`の重みとする。すべての不足が0なら、重みはすべて0とする。

重みと`basicGaps`はfocus候補の優先度を説明する入力であり、根拠のない話題を強制しない。profileは既存active Concernの強制closeやfocus書き換えに使わない。

### 3.2 Contextの補足

- `otherPersonModels`はEventのsubjectに絞る。Eventがなければ`user-main`に絞る。
- `concern-formation`では、Runtimeがretrievalのscope `all`、limit 4の結果を`contextMemories`として渡す。これによりBackground Experienceも候補になる。
- `memories`の検索語はparent focus、今回のexperience summary、observation summary、latest Desire focusから作る。
- `explorationCandidates`は100〜200件の`config/exploration-domains.yaml`から毎回ランダムに最大8件を取る。全件をモデルへ渡さず、永続cursorや固定順を持たない。

## 4. policy選択

`selectPolicy`はparent、previousCloseReason、experience、explorationCandidates、Contextなどから、4種のpolicyを1件選ぶ。

- `independent`
- `deepen`
- `bridge`
- `distant`

現在のselector promptは、上から次の順に判断する。

1. parentがなければ`independent`。
2. `previousCloseReason`が`stagnant` / `bored` / `stale` / `abandoned`なら、同じplay・Concernを続ける候補を避け、`distant`を優先する。親と性質を共有する候補が使えるなら`bridge`。
3. 今回のexperienceが親の下位問い・失敗・詳細なら`deepen`。
4. `explorationCandidates`が親と性質を共有するなら`bridge`。
5. それ以外は`deepen`。

selectorはpolicyとreasonだけを返し、focusやmotiveKindsは返さない。reasonは入力の事実だけから選んだ理由とし、ID、status、実行手順を書かない。

policyは内部専用の作成方針であり、Activityの`direction`へ監査用に残す。選ばれたpolicyと生成されたfocusが食い違ってもエラーにしない。

## 5. focus生成

`generateWithPolicy`は選択済みpolicyを入力に、focus、motiveKinds、reasonを1件作る。

| policy | 主な生成方針 |
|---|---|
| `independent` | 親のない独立した関心を、Self、otherPersonModels、Desire、Memoryから作る |
| `deepen` | 親の未解決の問い・Activity・根拠Memory・closeReason・失敗した方法から、より深い具体的な対象へ移る |
| `bridge` | 親から性質を一つ抽象化し、その性質を共有する別領域の対象へ移る。主な移り先はexplorationCandidatesから選ぶ |
| `distant` | 親から離れた対象へ移る。主対象はexplorationCandidatesから選び、最近の経験や現在の会話の対象を流用しない |

`bridge` / `distant`は抽象語だけで終わらせず、人物、作品、出来事、技術、場所などの検証可能な具体的対象へ着地させる。入力にない固有名詞や事実を作らない。

### 5.1 focusとmotiveKindsの制約

- focusは複数Eventにわたり残る一つの関心対象であり、初見で意味が分かる具体的な名詞句とする。
- 会話固有の略語・引用語は説明なしで使わない。
- 価値の検証、調査、理解などの動作、手順、日時、採点方法、結果、根拠、会話ログ、配送先、IDをfocusに含めない。
- `isAbstractOnly`に該当するfocusは拒否する。schema上の最大長は160文字で、promptでは20〜40文字程度を目安にする。
- motiveKindsは1〜3件。先頭を主motiveとし、近い意味を並べない。
- `curiosity`を既定値にしない。currentDesireや話題の分類だけから選ばない。
- 入力にない対象をfocusにせず、入力にない固有名詞・事実を作らない。

## 6. 保存

成功時は同じtransactionで次を保存する。

- `concerns`：新しいactive Concern
- `concern_activities`：`kind`はparentなしなら`created`、parentありなら`derived`。`reason`はcandidateのreason、`direction`は選択policy、`sourceConcernId`・`previousCloseReason`・`eventId`・`runId`・`reflectionId`を必要に応じて記録する
- `concern_web_evidence`：記事seedを使った場合だけ、`snapshotId`と`role: seed`を記録する

作成Activityの`evidenceMemoryIds`は現行のcreate経路では空配列とし、根拠はreasonに残す。parentは閉じない。activeがすでに存在する場合は、DBのone-active制約により失敗する。

## 7. 保存済みWeb記事seed

`seenArticle`は任意入力である。

- 選ぶのは`independent` / `bridge` / `distant`だけ。`deepen`では選ばない。
- policyとparentの組み合わせが通常と異なる場合は選ばない。
- 既存のWeb Archiveを検索し、検索結果のうちsummaryが空でない最初の記事を1件使う。新しいWeb取得は行わない。
- 検索語は次のとおり。
  - `bridge`：parent.focus + explorationCandidatesの先頭3件
  - `distant`：explorationCandidatesからランダム2件
  - `independent`：self.values + currentDesire.focus + memories[0].content
- 検索上限は3件。候補がなければ記事なしで生成を続ける。
- 記事の検索失敗はwarning logだけ残し、記事なしで生成を続ける。
- generatorは記事のtitle、source、fetchedAt、summaryだけを見る。snapshotIdは見ない。
- 使った記事のsnapshotは、Concern保存時に`concern_web_evidence`へ`role: seed`で記録する。

## 8. 検証と失敗時

- `selectPolicy`と`generateWithPolicy`は構造化出力をschemaで検証する。失敗時は同じ入力を用いて1回だけrepairし、それでも不正なら失敗する。
- policy選択または生成が失敗した場合は、ConcernもActivityも保存しない。active 0のまま残る。
- `concern-formation`の緊急createでも、他triggerと同じ2回のLLM呼び出しを行う。
- 記事の検索失敗・候補なしはConcern作成を失敗させない。
- createはparentを閉じず、既存active Concernを置き換えない。
- 出力には永続IDやstatusを含めず、RuntimeがID、時刻、所有者を付与する。
