# Concern作成の詳細設計

- DD-04（FR-121, FR-122, FR-27, FR-28, FR-68, FR-97, FR-131）：active 0のConcernを作るseed policy、Context、focus生成、探索候補、保存済み記事seed、監査保存を定める。

## 要件との関係

- FR-121、FR-122：`ConcernLifecycle.create`の前提、2回のLLM呼び出し、seed policyとfocus
- FR-27、FR-28：focusの具体性、探索領域カタログ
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
2. 共通Contextと、policy選択に必要な候補を読み込む。
3. `selectPolicy`が`deepen` / `memory` / `saved-article` / `exploration-domain`のどれか1つと理由を返す。
4. 選ばれたpolicyのseed Contextだけを用意する。`saved-article`では記事を1件選ぶ。
5. `generateWithPolicy`が`{ focus, motiveKinds, reason }`を返す。
6. 検証済みのcandidateを保存する。policyとfocusが食い違ってもエラーにしない。

LLM呼び出しは`selectPolicy` → `generateWithPolicy`の順を守り、1回にまとめない。`concern-formation`も含め、すべてのcreateがこの2回のLLM呼び出しを行う。

1回のcreateで使うseedは1つだけとする。`generateWithPolicy`へ渡すのは共通Contextと選択されたseed Contextだけであり、選ばれなかったseedの候補は渡さない。

## 3. 4つのpolicy

| policy | seed | 生成するConcern |
|---|---|---|
| `deepen` | parent Concern | 既存Concernの問い・Activity・根拠Memoryから、より具体的な関心へ深める |
| `memory` | Conversation Memory、Event Experience、Background Experienceなど | 過去の経験・予定・発言・関係から、まだ続いている問いをConcernにする |
| `saved-article` | 保存済みWeb Archiveの記事 | 記事の中から気になる主張・論点・対象を選び、focusへ派生する |
| `exploration-domain` | 探索領域カタログの候補 | ランダムな候補から、現在の関心の外側にある具体的な対象を選ぶ |

- `deepen`だけがparent Concernをseedに使う。
- ほかの3 policyはparent Concernをseedにしない。parentは系譜の監査記録には残せるが、生成ContextへparentのfocusやActivityを渡さない。
- `previousCloseReason`はpolicy選択の補助に使う。`stagnant` / `bored` / `stale` / `abandoned`のときは`deepen`を避け、別のseedを選ぶ。
- parentがない場合、`deepen`は選ばない。
- policyは内部専用の作成方針であり、Activityの`direction`へ監査用に残す。
- seedとなる候補がないpolicyは選ばない。選んだあとに候補が得られない場合の扱いは、seedごとに下で定める。

### 3.1 `deepen`

- parent Concernが必要である。
- parentのfocus、motiveKinds、直近Activity、根拠Memory、closeReason、失敗した方法を使い、親の下位問いへ進む。
- 入力にない固有名詞・事実を作らず、親の具体的な対象を引き継ぐ。
- 既存Concernの単なる言い換えや同じ内容の繰り返しをfocusにしない。

### 3.2 `memory`

- 関連するConversation Memory、Event Experience、直近のBackground Experienceを使う。
- 必要に応じてRelationship / otherPersonModel、Selfの価値観、currentDesireも判断材料にする。
- ユーザーが以前に話した予定・過去の発言は、Conversation Memoryまたは関連するEvent Experienceとして扱う。別個の「ユーザー予定Memory」は持たない。
- Scheduled Taskは実行責務の正本であり、必要なら補助情報として参照する。ConcernのseedはMemory・Experience側の内容を主にする。
- 単発の一時的な感情や現在の会話だけを根拠にしない。複数Eventにまたがる関心になるかを確認する。

### 3.3 `saved-article`

- 既存Web Archiveの保存済み記事だけを候補にする。新しいWeb取得は行わない。
- 記事の検索語は、現在のSelfの価値観、currentDesireのfocus、今回のObservationなどから作る。explorationCandidatesとMemoryは検索語に使わない。
- Web Archiveの検索上限は3件とし、summaryが空でない最初の記事を1件使う。
- generatorは記事のtitle、source、fetchedAt、summaryを見る。snapshotIdは見ない。
- 記事の内容から、気になる主張・論点・対象を一つ選び、具体的なfocusへ派生させる。記事の要約そのものをfocusにしない。
- 記事を選べない場合、別のseedへfallbackせず、そのcreateではConcernを作成しない。検索失敗も同じ扱いとし、warning logを残す。
- 使った記事のsnapshotは、Concern保存時に`concern_web_evidence`へ`role: seed`で記録する。これはConcernの根拠本体ではなく、作成seedの出所監査記録である。

### 3.4 `exploration-domain`

- `config/exploration-domains.yaml`の100〜200件から、ランダムな最大8件を`explorationCandidates`として使う。
- 全件をモデルへ渡さず、永続cursorや固定順の巡回を持たない。
- `explorationCandidateDetails`は候補のlabel、description、sourceを持つ。
- 候補から具体的な対象を1つ選び、その対象が残る動機を1〜3件のmotiveKindsで表す。
- 候補の存在や地図の広さそのものを動機にしない。

## 4. Context

### 4.1 共通Context

すべてのpolicyに渡すContextは次のとおり。

| 入力 | 内容と上限 |
|---|---|
| `self` | 自分のperson_model aspects |
| `otherPersonModels` | 対象subjectのRelationship。最大8件 |
| `concernFocusContext` | 対象subjectのPersonKnowingProfile、basicGaps、正規化済みweights |
| `currentDesire` | 入力値。なければ最新Run結果のDesire |
| `emotionEpisodes` | active / residualのview。最大12件 |
| `selfChange` | 最新のSelfChange。`concern-formation`では渡さない。本文は最大1,200文字 |
| `substrate` | structured profileと利用可能Toolから作る自然言語view |
| `observation` | 今回のEvent observationのsummary、facts。必要時のみ |
| `experience` | 今回確定したExperienceのsummary、facts。必要時のみ |
| `trigger` | `concern-formation` / `concern-due` / `post-event` / `reflection` |

### 4.2 seed Context

| policy | 追加で渡すContext |
|---|---|
| `deepen` | `parent`、`parentDetails`（focus・motiveKinds、直近Activity 10件、根拠Memory最大5件） |
| `memory` | `memories`（最大8件）、`recentExperiences`（最大4件）、`backgroundExperiences`（直近最大4件） |
| `saved-article` | `seenArticle`（title、source、fetchedAt、summary） |
| `exploration-domain` | `explorationCandidates`（最大8件）、`explorationCandidateDetails` |

`memories`にはRuntimeが渡した`contextMemories`を含める。`concern-formation`ではretrievalのscope `all`、limit 4の結果が渡される。検索語は今回のexperience summary、observation summary、latest Desire focusから作る。parent Concernのfocusは検索語に使わない。

### 4.3 subjectとprofile

- eventIdがある作成では、Eventに非selfのsubjectがあればsubject_idをUTF-16 code unit順に並べた先頭を使う。
- eventIdがある作成でEventにsubjectがなければ`user-main`を使う。
- eventIdがある作成でEventのsubjectがselfだけならprofileを付けない。
- eventIdがない作成では`user-main`を使う。

`concernFocusContext`は[person-knowing.md](person-knowing.md)のPersonKnowingProfileを使う。基本情報、話題の広さ、話題の深さ、人物モデルの不足度を正規化し、`basic` / `breadth` / `depth` / `personModel`の重みとする。すべての不足が0なら、重みはすべて0とする。

重みと`basicGaps`はfocus候補の優先度を説明する入力であり、根拠のない話題を強制しない。profileは既存active Concernの強制closeやfocus書き換えに使わない。

## 5. policy選択

`selectPolicy`は共通Context、parentの有無、previousCloseReason、experience、利用可能なseed候補から、4 policyのうち1つと理由を返す。

- parentがなければ`deepen`を選ばない。
- `previousCloseReason`が`stagnant` / `bored` / `stale` / `abandoned`なら`deepen`を避け、別のseedを選ぶ。
- `deepen`以外はparent Concernをseedにしない。
- 候補が存在しないseedを選ばない。`saved-article`はpolicy選択後に記事を探すため、記事が得られなければcreateしない。
- selectorはpolicyとreasonだけを返し、focusやmotiveKindsは返さない。
- reasonは入力の事実だけから選んだ理由とし、ID、status、実行手順を書かない。

policyは内部専用であり、focusと食い違ってもエラーにしない。policyはcreateの結果を監査するためActivityの`direction`へ残す。

## 6. focus生成

`generateWithPolicy`は選択済みpolicyの共通Contextとseed Contextだけを使い、focus、motiveKinds、reasonを1件作る。

- `deepen`はparentの未解決の問い・Activity・根拠Memory・closeReason・失敗した方法から、より深い具体的な対象へ移る。
- `memory`は関連Memory・Experience・Relationshipから、まだ続いている問いを具体化する。
- `saved-article`は記事の具体的な主張・論点から関心対象を一つ選ぶ。記事の要約をfocusにしない。
- `exploration-domain`はexplorationCandidatesから具体的な対象を選ぶ。

すべてのfocusは、複数Eventにわたり残る一つの関心対象であり、初見で意味が分かる具体的な名詞句とする。会話固有の略語・引用語は説明なしで使わない。検証・調査・理解などの動作、手順、日時、採点方法、結果、根拠、会話ログ、配送先、IDをfocusに含めない。`isAbstractOnly`に該当するfocusは拒否する。schema上の最大長は160文字で、promptでは20〜40文字程度を目安にする。

motiveKindsは1〜3件。先頭を主motiveとし、近い意味を並べない。`curiosity`を既定値にせず、currentDesireや話題の分類だけから選ばない。入力にない対象をfocusにせず、入力にない固有名詞・事実を作らない。

## 7. 保存

成功時は同じtransactionで次を保存する。

- `concerns`：新しいactive Concern
- `concern_activities`：`kind`はparentなしなら`created`、parentありなら`derived`。`reason`はcandidateのreason、`direction`は選択policy、`sourceConcernId`・`previousCloseReason`・`eventId`・`runId`・`reflectionId`を必要に応じて記録する
- `concern_web_evidence`：記事seedを使った場合だけ、`snapshotId`と`role: seed`を記録する

作成Activityの`evidenceMemoryIds`は現行のcreate経路では空配列とし、根拠はreasonに残す。parentは閉じない。activeがすでに存在する場合は、DBのone-active制約により失敗する。

## 8. 検証と失敗時

- `selectPolicy`と`generateWithPolicy`は構造化出力をschemaで検証する。失敗時は同じ入力を用いて1回だけrepairし、それでも不正なら失敗する。
- policy選択または生成が失敗した場合は、ConcernもActivityも保存しない。active 0のまま残る。
- `saved-article`で記事を選べなかった場合は、別seedへfallbackせずcreateしない。active 0のまま残る。
- `memory`で参照できるMemory・Experience・Relationshipがない場合は、推測でfocusを作らない。
- `exploration-domain`で候補がない場合は、推測でfocusを作らない。
- createはparentを閉じず、既存active Concernを置き換えない。
- 出力には永続IDやstatusを含めず、RuntimeがID、時刻、所有者を付与する。
