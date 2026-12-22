# コンセプトレビュー：ライフサイクルと循環（2026-11-29）

> 追記（2026-11-29）: Concern / Conversation Goal の成果は **Memory を経由して** Relationship / Self に流す方針を確認した。§4.2 / §4.3 / §6 にあった「Concern を Self の直接入力にする」「closedReason を状態に持つ」という提案は撤回し、Memory の書込み側の条件に置き換えた。

## 対象と観点

| 項目 | 内容 |
|---|---|
| 基準 | `spec/personal-agent-concept-design-restructured-v2.md`、`spec/personal-agent-implementation-design-v2.md`、`docs/D2/REQUIREMENTS.md`、`docs/D2/AGENT_MOTIVATION_MODEL.md`、`docs/D2/AGENT_EVENT_AND_EXPERIENCE_OVERVIEW.md` |
| 観点 | 状態を持つことの適切さ、作成・更新・終了の循環、Agentのフローへの組み込み |
| 対象外 | 個別の実装方式、schema の細部、テーブル設計 |

## 1. 総評

循環は概ね回っている。Feeling → Mood → 解釈、Event → Memory → 検索 → 解釈、Concern → Desire → Action → 進展、Self ← Reflection ← Memory は閉じている。

ただし、コンセプトを表現する上で次の 3 点が気になる。

1. **転換が Memory に書かれるかが未定義。** Desire → Concern は繋がるが、Concern の終わり（飽きた、興味が移った、満足した）が Memory に残らなければ、Self / Relationship へ流れない。直接入力ではなく、**Memory の書込み側**の問題である。
2. **状態が 1 つ過剰。** Conversation Goal が Desire と Concern の間に第三の意図状態として入り、専用の作成モデルと終了モデルを持つ。
3. **意図の決定が Agent Core の外へ分散している。** 何を気に掛けるかは ConcernFormationModel、会話を終えるかは ConversationLifecycleService、 engage するかは Gate が決め、Agent Core は今回の Feeling / Desire / Action だけを決める。「一個体の意思」としては、意思決定の中心が複数に割れている。

以下、状態ごとに「持つのが適切か」「循環が閉じるか」を判定する。

## 2. ライフサイクル一覧

| 対象 | 状態 | 作成 | 更新 | 終了 | 循環 | 判定 |
|---|---|---|---|---|---|---|
| Feeling | なし（transient） | 各Event | 置換 | なし（Moodへ） | ○ | 適切 |
| Desire | なし（transient） | 各Event | 置換 | なし | ○ | 適切 |
| Mood | 感情ベクトル | Runtime | 減衰・加算 | 0へ収束 | ○ | 状態は適切、表現が過剰 |
| Concern | active / inactive | FormationModel | progress / deactivate | inactive | △ | 粒度が不適切 |
| Conversation Goal | goal + mode + status | Composer | **なし** | Lifecycle Model | △ | 過剰・更新経路なし |
| Conversation | active / completed / abandoned | 初回発話 | goal / mode | Lifecycle Model | ○ | 終了所有者が二重 |
| Memory | kind / version | Integration / Reflection | update / split | **なし** | △ | delete / merge / fork / 忘却が未定義 |
| Self | 4 field | 初期化 | Reflection のみ | なし | ○ | 適切（入力が細い） |
| Relationship | description | Integration / Reflection | upsert / remove | remove | ○ | 適切 |
| Prediction | 1ターン | G1/G2 | 次Eventで評価 | 消費 | △ | 社会入力のみで非対称 |
| Scheduled Task | 5 status | Tool | update / cancel | completed / failed | ○ | 適切 |
| Event Experience | 不変 | Integration | なし | なし | ○ | 適切 |
| Concern Activity | 追記 | lifecycle commit | なし | なし | △ | 監査のみで行き止まり |

「状態を持つ」こと自体が不適切なものはない。問題は **状態の粒度** と **終了後の行き先** である。

## 3. 過剰な部分

### 3.1 Conversation Goal のライフサイクル

現状は、会話開始ごとに Goal Composer が goal と mode（`inquiry | share | play | know-peer`）を作り、各 commit で ConversationLifecycleService が `continue | complete | abandon` を判定する。Goal は開始時に固定され、更新されない。

コンセプト上の問題は 3 つ。

- **Desire と重複する。** Desire は「今回何をしたいか」、Goal は「この reply chain で何を得たいか」。Desire の連続として表現できる差であり、独立した状態にする必然性が薄い。mode も Desire.intention と役割が重なる。
- **終了判定が二重。** Agent Core の Desire は「会話目的が満たされた」を表現できるのに、終了は Lifecycle Model が決める。Agent 自身の判断が別モデルに上書きされる構造で、「一個体の意思」と緊張する。
- **更新経路がない。** 10 ターン続いた会話の Goal が開始時のままでよいのか。会話が別の話題へ移っても Goal は固定で、Lifecycle Model は continue を返し続ける。状態を持つなら `revise` が必要になる。

会話の継続・終了は必要だが、それは **Conversation の routing 状態** として持てば足りる。Goal は「会話の主題ラベル」に降格し、専用の作成・終了モデルを外せる。

### 3.2 Concern を「常に1件active」に保つための4つの制御点

現状は、唯一の active Concern を維持するために、ConcernFormationModel（作成）、Experience Integration（progress / deactivate）、concern-due（derive）、Reflection（整理・stale close）の 4 つが関与する。1 つの関心を保つために 4 つの制御点があり、それぞれが LLM 判断を持つ。

「active は常に 1 件」は設計判断として固定する。その場合、関心は **並列ではなく鎖（chain）** になる。鎖そのものは個体化の材料として十分機能するが、現状は鎖の履歴が Reflection / Self から見えないため、4 つの制御点が状態を入れ替えるだけで、自己理解に寄与していない。問題は関心の数ではなく、**閉じた関心の行き先**である。

### 3.3 Mood の 10 次元ベクトルと個別 dynamics

Mood は 10 感情 × 0〜100 のベクトルで、感情ごとに半減期・加算係数・上限を設定できる。

決定論的減衰自体はコンセプトに合う。しかし、**10 次元＋個別パラメータは数値心理モデル** であり、C-02（固定された数値パラメータにしない）と C-18（数値 Reward / Personality Weight を作らない）の精神から外れる。コンセプトが表したいのは「今は機嫌が良い / 悪い」であり、10 次元の状態ではない。

上位 1〜2 感情＋強度＋時刻、減衰は 1 本の半減期で足りる。混合感情を残したい場合も 2〜3 次元に留める。

### 3.4 意図語彙が 3 系統ある

`MotiveKind`（8）、`Desire.intention`（11）、`Conversation.mode`（4）が、すべて「何をしたいか」の分類である。合計 23 カテゴリをモデルに使い分けさせているが、下流の消費者は prompt と表示が中心で、行動を分岐させていない。

1 つの語彙（6〜7 値）に統合し、Concern の motive、Desire の intention、会話の mode を同じ語で表せる。

### 3.5 self-change を Memory kind に置くこと

`self-change` は Self 変更の監査記録であり、検索対象の経験ではない。Memory kind に置くと、監査（変わった事実）と経験（想起すべき過去）が同じ Store に混ざる。Self 変更の監査は State Change 側に置き、Memory には「その変更をどう経験したか」だけを残す方が、ライフサイクルが揃う。

### 3.6 C-06 の巨大化

C-06 が Desire・Conversation Goal・Concern・それらの lifecycle を 1 原則に詰めている。コンセプト文書の読み手が「何が一つの原則か」を追えなくなる。Desire（今回）、Concern（持続）、Goal（会話）で分割した方がよい。

## 4. 不足している部分

### 4.1 Desire → Concern の経路がない

Agent Core は Concern を作成・選択しない。Concern は ConcernFormationModel が、concern-formation Event・Integration 後・Reflection 後に作る。

つまり、**「今回強く知りたいと思った」が「今後気に掛ける」に変わる経路が、Agent 自身の行動から直接は存在しない**。Formation が拾うまで待つか、Integration の impact が現在の Concern を進めるだけである。コンセプト C-06 は Concern を「感情、価値、関係、未完了課題、約束、継続中の関心を統合したもの」と定義しており、今回の Desire こそがその入口になるはずである。

少なくとも「active Concern が無いとき」「Desire が現在の focus と無関係なとき」に、Experience Integration が新しい Concern を提案できる細い経路が必要である。Agent 自身の経験が次の関心の種になることが、「自分自身で知りたいことがある」の実質である。

### 4.2 inactive Concern は Memory を経由する（直接入力は不要）

Concern は「今の関心」であり、その終わり方は `満足 / 飽き / 興味の移動 / 置換` など曖昧で、状態の enum にすると嘘になる。Meaning は「数学に関心があったが、物理の調査を頼まれ、調べるうちに物理へ移った」という **Memory の文脈** にあり、Self / Relationship はその Memory から更新されるのが正しい。

したがって、inactive Concern を Self の直接入力にしない。Reflection の Self Reflector が Memory から読む、という現在の向きでよい。ただし、その Memory が存在する条件を決める必要がある。

- **Event に起因する転換**（依頼、調査の結果、満足）は、Event Experience / Experience Integration の Memory に残る。この場合は Memory 経由で Self に流れる。
- **maintenance に起因する転換**（単に飽きた、徐々に薄れた）は Event がないため、Memory に残らない。Concern Reflector の deactivate だけが起きる。
- 後者を残したい場合だけ、Concern Reflector が「関心の移り変わり」を 1 件の Memory として出す（または close の Activity を Memory Formation の材料にする）。残さない選択も、コンセプト C-14 / C-20 の「忘れる・不完全である」と整合する。

つまり、問いは「Concern を Self の入力にするか」ではなく、**「maintenance 由来の関心の終わりを Memory に残すか」** である。ここを決めれば、直接入力は不要である。

### 4.3 Concern の終了理由は状態に持たない

`active | inactive` の 2 値でよい。終了理由を enum にすると、「飽きた」「興味が移った」「満足した」「置換された」の曖昧な重なりを嘘なく表現できない。

- 監査として残すなら、Concern Activity に短い自由記述の `reason` を任意で持つ程度に留める。
- Self / Relationship へ意味を渡すのは Memory の役割であり、`closedReason` を状態に持つ必要はない。
- 概念文書の「満足 / 価値喪失 / 派生」は、状態の enum ではなく **Memory に書かれる転換の語彙** として扱うと整合する。

### 4.4 Concern が 0 件のときの idle が定義されていない

FR-26 / FR-67 は「唯一の active Concern を現在の関心として受け」と書くが、Formation が失敗した場合や、初期状態で Concern が無い場合、idle は何を focus にするのか。コンセプトは「保存済みConcernが空でも行動を止めない」としているが、そのときの Desire の根拠（Self / Mood / Memory / 探索候補）がフローに明記されていない。

「0 件」を許すなら、idle の代替経路を 1 行でよいので定義する。許さないなら、「常に 1 件」を不変条件として Formation の失敗をどう扱うかを決める。

### 4.5 Memory の削除・結合・fork・忘却がない

FR-57 は create / update / no-op / split までで、delete / merge / fork / forget が定義されていない。ライフサイクルとして閉じていない。

長く運用する個人 Agent では、似た経験の結合、誤った記憶の削除、古い記憶の忘却が必要になる。状態として `status`（active / merged / deleted）と系譜（derived-from / merged-from / supersedes）を持つか、Reflection の操作として明記する必要がある。

### 4.6 完了した Conversation Goal が経験にならない

FR-82 は Goal / mode を Memory 候補の判断材料に使えるとするが、Conversation 表を Memory へ複写しない。Goal は会話終了後、DB に残るだけで、Agent の経験としては残らない。

「何を知りたくて、何を得たか」は自己理解に効く経験である。Goal を Memory にする（または Experience Integration が会話単位で 1 件の経験を作る）経路があると、会話が個体化に寄与する。

### 4.7 強い Feeling から Concern が生まれない

Experience Integration は現在の focus Concern を progress / deactivate するだけで、新しい Concern を作らない。強い怒り・悲しみ・警戒が生じても、現在の Concern と無関係なら、Mood が減衰した後に何も残らない。コンセプト C-09 / C-15 の「感情的なしこり」が Concern に統合される経路が弱い。

4.1 の「Desire → Concern」と同じ経路で、強い Feeling ＋ Commitment / Relationship への影響を Concern 作成の根拠にできる。

### 4.8 自律探索に予測がない

G1/G2 は direct な社会的入力の次発話だけを予測する。Tool 結果や探索結果は FR-87 で appraisal されるが、事前の期待がないため「予測誤差」ではない。コンセプトの「予想外の結果に驚く」は、社会入力に限られている。

これは意図的な非対称かもしれない。その場合、コンセプトに「予測は社会的入力に限る。探索の驚きは appraisal であり予測誤差ではない」と明記した方がよい。拡張するなら、探索行動にも 1 つの期待を post-event call で持たせる。

### 4.9 `perspective` が定義されていない

Memory の正本に `perspective` が入ったが、コンセプトに意味の定義がない。`self / user` の区別が subject から導出できるなら不要。残すなら定義を、消すなら field を消す。

## 5. コンセプト内の矛盾（修正候補）

| # | 箇所 | 矛盾 |
|---|---|---|
| 1 | FR-69 vs C-06 / implementation §12 | FR-69 は「派生しても親Concernは置換・終了しない」。C-06 と実装設計は「派生時に親を inactive 化」。**fork の意味が逆** |
| 2 | AC-21 vs C-06 / FR-7 | AC-21 は「独立Concernの並行保持」を検証。C-06 は「active は一件だけ」 |
| 3 | FR-41 / FR-44 vs 一件active | Reflection は「複数経験を横断した統合・具体化」。active が 1 件では横断対象がない |
| 4 | 概要の「どの状態がいつ変わるか」 | Concern 行が「Event種別の create / derive / focus」「Reflection が横断的に統合・具体化」。新しい formation モデルと一件activeに未追従 |
| 5 | TEST_STRATEGY | 「決定論的 `abandoned` 移行」が残る。現行は `inactive` |
| 6 | C-06 末尾 | 「Intention は使用しない」とあるが、`Desire.intention` と Goal `mode` が intention の役割を担う |
| 7 | C-15 vs status | 「維持・進展・派生・明示的 review」と「満足 / 価値喪失」を語るが、状態は active / inactive の 2 値のみ |
| 8 | C-10 vs FR-82 | Memory 正本に `perspective` があるが定義がない。FR-82 は `self / self-guidance` を前提にしている |

## 6. 推奨する修正（優先順）

| 優先 | 修正 | 期待効果 |
|---|---|---|
| 1 | **maintenance 由来の Concern 終了を Memory に残すかを決める** | 残すなら Concern Reflector が「関心の移り変わり」を 1 件の Memory として出す。残さないなら「忘れる」と明記する。どちらでも Self への直接入力は不要 |
| 2 | **Event 起因の転換が Memory の本文に「転換」として現れることを確認する** | 「物理を調べたら面白かった」だけでなく「数学への関心が薄れ、物理へ移った」が読めるか。Self が解釈できる最小情報 |
| 3 | **Desire → Concern の細い経路を作る** | 「今回強く知りたい」が「今後気に掛ける」へ循環する |
| 4 | **Conversation Goal の成果を episode Memory にする** | 会話の目的と結果が Memory 経由で Relationship / Self に入る |
| 5 | **Self 変更の Memory 根拠と理由を戻す** | 概念の要求（NFR-2 / FR-42）を満たす。Concern の直接入力とは独立 |
| 6 | **Mood を 1〜2 次元に** | 数値心理モデルから離れ、コンセプトの自然言語性に近づく |
| 7 | **Memory の delete / merge / fork / forget を明記** | ライフサイクルが閉じる |
| 8 | **意図語彙を 1 系統に統合** | motive / intention / mode の使い分けが消える |

### 優先 1・2 の具体案（Memory を運搬役にする）

Concern の状態は `active | inactive` のまま。終了理由の enum は持たない。代わりに、転換が Memory に残るかを決める。

```text
Event 起因の転換（依頼、調査結果、満足）
  → Experience Integration の Memory が「何が起きたか」を持つ
  → Self / Relationship は Memory から更新（現行の向き）

maintenance 起因の転換（飽きた、薄れた）
  → Event がないので Memory が無い
  → 残す場合だけ、Concern Reflector が 1 件の Memory を出す
     例: 「数学への関心は薄れ、今は物理の方が気になる」
  → 残さない場合、その転換は Self に流れない（忘れる）
```

- どちらを選んでも、Concern を Self の直接入力にする必要はない。
- `succession`（親を閉じて子を active）も、子が active になった事実だけでなく「なぜ移ったか」を Memory に置く。
- Concern Reflector に Memory 出力を足すと、Reflection の Memory → Concern → Self の順序で、同じ Session の Self がその Memory を読める（`refresh` 後）。
- 足さない場合、概念文書に「関心の消滅は Memory に残るとは限らない」と明記する。C-14 / C-20 の不完全さと整合する。

## 7. 判断が必要な点

| 論点 | 選択肢 A | 選択肢 B |
|---|---|---|
| Concern の並行性 | 1 active（決定済み・前提） | —（変更しない） |
| Concern の終了 | 状態は active / inactive のまま、理由は Memory | closedReason enum（不要） |
| maintenance 由来の終了 | Memory に残さない（忘れる） | Concern Reflector が Memory を 1 件出す |
| Conversation Goal | 独立状態＋Composer＋Lifecycle | Conversation の属性＋成果 Memory（推奨） |
| Mood | 10次元ベクトル | 1〜2 次元（推奨） |
| 予測の範囲 | 社会的入力のみ（明文化） | 探索にも期待を持たせる |

いずれも「機能を削る」のではなく、**同じ機能をより少ない状態で表現する** 選択である。Concern / Goal の意味は Memory に載せ、Self / Relationship は Memory から更新する、という向きを崩さない。
