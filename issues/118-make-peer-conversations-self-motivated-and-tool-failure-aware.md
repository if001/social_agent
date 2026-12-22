---
created_at: 2026-11-28
status: done
type: change
plan: []
requirements: [FR-20, FR-21, FR-76, FR-87, FR-90, FR-91, FR-94, FR-114, 追加]
requires: agent
---

# 118 peer会話をTool失敗から切り離し、自己動機の会話へ戻す

元計画：2026-11-28 の shiro / aka 本番会話レビュー

## Background

shiro / aka の直近の返信連鎖では、論文本文の一部取得をきっかけに、HTTP 500 / 403、Web Archive の読取り上限、検索・本文の空振りを、両者が繰り返し確認・分担・将来確認する会話へ変換していた。取得済みの根拠は存在したにもかかわらず、外部サービス又はRun予算の制約が会話の中心になっている。

同じ連鎖ではConversation Goal自体は返信ごとに再生成されていない。ただし、進行中の同一主題に対し自律通常投稿が新しいrootを作り、別のGoalが並行している。2026-11-28時点の本番DBでは active Conversation が shiro 25件、aka 29件であり、会話経験のMemory化・検索・Composer入力と、完了後の整理が不足している。

現行ComposerはGoalを「得る・確かめる・伝える・変える」一種類の自由文として作る。Observation Gate / social-messageは自発表現を許すが、相手の見方を知る、遊ぶ、脱線するという非研究的な社会的動機を、会話開始・継続・終了の明確な選択肢として扱えていない。そのため、Feelingも `curiosity` / `relief` へ寄り、Agentの飽き、苛立ち、驚き、遊び、相手への好奇心が会話の分岐・終結へ使われにくい。

## Scope

- Conversation Goalへ最小の会話モードenumを追加する。候補は `inquiry`、`share`、`play`、`know-peer` とし、DBの正本にはenumを保存する。
- Agent Core / Observation Gateへ渡すConversation Goalは、enum codeだけでなく、自然言語でモードの意味と現在のGoalを短く整形する。例：`know-peer` は「相手の見方や好みを少し知りたい」、`play` は「自分が面白がった連想・感情を相手と少し遊びたい」として渡す。
- Tool実行結果を、少なくとも「取得済み根拠ありの部分成功」「Agentが方法を変えられる失敗」「外部サービス又は権限で今回解決できない失敗」「今回Runの読取り／予算上限」「検索結果なし」に機械的に意味分類する。監査には生の結果を保持し、`web_list` / `web_page`を含むAgent向けTool Resultは既存の自然言語viewを通して分類済みの短い意味だけを返す。HTTP codeやraw error文字列をAgentへそのまま渡さない。
- 外部サービス障害、アクセス拒否、今回Runの読取り／予算上限は、同一Conversationにおける同経路反復、peerへの代行依頼、Scheduled Task化の根拠にしない。部分成功では取得済み根拠を優先する。
- peer会話では、Goalを進める、Goalを終える、自己動機のある別枝へ移る、の三つを選べるようにする。別枝は、研究上の未解決だけでなく、自分の関心・飽き・遊び・相手への好奇心・Feelingから始められる。ただし礼儀、同意、失敗の報告だけを新しいGoalにしない。
- ConcernはAgentごとに現在activeなものを最大一件だけ持つ。active Concernは現在の持続的な動機であり、非active Concernは以前の関心の履歴として残す。通常のAgent CoreはConcern一覧から選択しない。Experience IntegrationとReflectionは、今回又は複数経験に照らして現在のConcernを維持・進展・非active化する。非active化の後は、同じ形成ロジックが新Concernを作る。Concernの内容生成はAgent Coreの`concern_propose` Toolへ依存せず、共通の`ConcernFormationModel`が`Self / Mood / 今回の経験 / 関連Memory / 必要なら旧Concern`から`focus / motiveKinds`を作る。concern-formation Event、Experience Integration、ReflectionはこのModelを直接利用する。
- `concern_list`、`concern_get`、`concern_history`は削除する。通常Agent Core、G3、ReflectionはRuntimeが入力へ添える唯一のactive ConcernをIDなしで扱う。inactive Concernの履歴はDBとDebug監査に残すが、LLMの一覧・ID指定検索には使わない。新ConcernはMemoryを主根拠とし、activeからの切替直後だけ`previousConcern`を補助入力にする。
- 同一Concern又は近接主題から新rootが生じても、そのこと自体は制限しない。Composerは別Conversationの専用履歴や直接のConversation一覧を読まないが、同じ相手との直近最大4発話だけからなる短期対話viewは入力に使える。短期viewは受信本文とcommit済み自Bot本文だけを時系列で持ち、Tool・結果・内部判断・Goalを含めない。会話をまたぐ持続的な経験はMemory化され検索できた場合だけ利用する。会話Memoryの保存・検索・Composer入力が機能すれば、既存Conversationと実質的に同じGoalの複製は自然に少なくなる。頻発する場合は、後段の重複判定ではなくこの上流経路の不備として調査する。Conversationの終了・放棄・再開、唯一のactive Concernの維持・切替、ConversationとConcernの関連付けを、既存のConcern Activity・Conversation・Event・Memoryで導出できるか確認してから、必要最小の検索／保存項目を決める。
- FeelingのカテゴリやRuntimeのMood減衰規則は維持する。Tool失敗、発見、相手の反応がSelf・Mood・Goalへ実際に意味を持つとき、`sadness`、`anger`、`surprise`、`anxiety`、`vigilance`、`boredom`、`pride`等を `curiosity` / `relief` と同等に選べるよう、prompt・skill・Tool viewを整える。FeelingからActionへの固定対応表は作らない。
- 一次仕様、要件、Architecture、Event overview、Motivation model、skill、schema description、test strategy、Debug UIのConversation表示を同期する。

## Out of scope

- 人間用とpeer用の別Agent Core、別Concern、別Memory pipelineを作ること。
- Toolの生エラー又は監査記録を削除すること。
- すべての会話を一つの長期Conversationへ統合すること。
- Feelingを固定的にActionへ対応付けること。
- Agentの自由な探索をScheduled Taskとして自動予約すること。

## 差分

| 種別 | ID | 内容 | 文書 |
|---|---|---|---|
| MODIFIED | C-06, C-16, C-17 | Concernを単一の現在動機として形成・非active化し、Tool結果を発話・会話課題へ機械的に昇格させず、部分成功・外部制約・自律的な話題転換を扱う | `spec/personal-agent-concept-design-restructured-v2.md` |
| MODIFIED | FR-20, FR-21, FR-76, FR-87 | Tool失敗の会話上の扱い、Feelingによる継続・終了・脱線を定義する | `docs/D2/REQUIREMENTS.md` |
| MODIFIED | FR-90, FR-91, FR-94 | Conversation mode、Goalの分岐、会話Memory経由の文脈継承、継続／終了を定義する | `docs/D2/REQUIREMENTS.md` |
| MODIFIED | FR-114 | Tool Resultの自然言語viewに意味分類を反映し、raw HTTP / provider errorをAgentへ直接公開しない | `docs/D2/REQUIREMENTS.md` |
| MODIFIED | ADR-20, ADR-21, ADR-26 | Tool view、peer ingress、Conversation正本と会話Memory経由の文脈継承を同期する | `docs/D2/ARCHITECTURE.md` |
| MODIFIED | Event overview / Motivation model / Test strategy | Event flow、感情、会話モード、検証を同期する | `docs/D2/AGENT_EVENT_AND_EXPERIENCE_OVERVIEW.md`, `docs/D2/AGENT_MOTIVATION_MODEL.md`, `docs/D2/TEST_STRATEGY.md` |

## 影響範囲

検索した語：`ConversationGoal`、`conversation_goal_compositions`、`conversations.goal`、`peer-initiation`、`Observation Gate`、`social-message`、`Tool failed`、`web_list`、`web_page`、`recipient`、`Feeling`

| 場所 | 内容 | 対応 |
|---|---|---|
| `src/application/conversation-goal.ts` | Goal出力契約 | 更新する |
| `src/infrastructure/agent/conversation-goal-model.ts` | Composer prompt / JSON schema | 更新する |
| `src/application/agent-runtime.ts` | 自律peer開始と現在のConcern／Conversation focusの選択 | 設計確定後に更新する |
| `src/infrastructure/persistence/schema.ts` | Conversation mode、必要ならConcernとの関連の正本 | 設計確定後にmigrationを伴い更新する |
| `src/infrastructure/persistence/postgres-agent-context-loader.ts` | active Goalとautonomous focus候補の復元 | 設計確定後に更新する |
| `src/infrastructure/persistence/postgres-conversation-repository.ts` | reply chain解決 | modeを壊さないことを検証する |
| `src/infrastructure/agent/tool-result-model-view.ts` | Agent向けTool結果の自然言語view | 更新する |
| `src/infrastructure/tools/web-tools.ts` | Web結果・失敗の意味分類に必要な情報 | 更新する |
| `src/infrastructure/agent/observation-gate-model.ts` | `engage`の自己動機 | 更新する |
| `skills/social-message/SKILL.md` | peer会話の継続・分岐・終了 | 更新する |
| `src/infrastructure/agent/deep-agent-prompt.ts` / `deep-agent-harness.ts` | FeelingとActionの共通契約 | 更新する |
| `src/infrastructure/ui/debug-ui*` 等 | mode・分類済み会話判断の表示 | 調査して必要なら更新する |
| `tests/unit`, `tests/system`, `tests/integration`, `tests/live` | mode、失敗分類、会話Memory経由の文脈継承、Feeling、DB migration | 更新・追加する |

## 上流への反映

| 文書 | 反映内容 | 状態 |
|---|---|---|
| `spec/personal-agent-concept-design-restructured-v2.md` | Tool失敗を会話目的へ誤変換しないことと、遊び・相手への好奇心を含む会話動機 | 承認済み |
| `spec/personal-agent-implementation-design-v2.md` | Conversation Goal mode、Tool結果分類、Context Builderの詳細 | 承認済み |
| `docs/D2/REQUIREMENTS.md` | FR-20 / 21 / 76 / 87 / 90 / 91 / 94 / 114 | 反映済み |
| `docs/D2/ARCHITECTURE.md` | ADR-20 / 21 / 26 | 反映済み |
| `docs/D2/AGENT_EVENT_AND_EXPERIENCE_OVERVIEW.md` | social Event とConversation flow | 反映済み |
| `docs/D2/AGENT_MOTIVATION_MODEL.md` | Feeling・Desire・Conversation Goalの関係 | 反映済み |
| `docs/D2/TEST_STRATEGY.md` | unit / integration / live検証 | 反映済み |

## Implementation notes

- `mode` は正本データとして小さいenumにし、Agentへの入力は `会話の向き: 相手の見方や好みを少し知る` のような自然言語viewにする。skill / promptへenumの意味を重複記載しない。
- Tool失敗の意味分類はTool実装又は共通Runtimeの決定論的な責務にする。`web_list` / `web_page`は生のHTTP statusやprovider errorでなく、分類済みの自然言語viewを返す。LLMは分類を推測せず、そのviewを現在の関心・Feeling・Goalと照らして、続行・終了・別枝のどれにするかを判断する。
- 会話Memoryの保存・検索を監査する。会話全文やConversation Goalの専用複写を保存するのでなく、後に別Conversationで利用すべき経験だけが「誰から何を聞き、自分は何を知りたい／確かめたいと受け取ったか」を短い検索可能な本文で残ることを確認する。Experience Integrationには、会話経験を残す意味判断のためだけに最小のGoal / mode viewを渡す。該当Memoryがない会話は別rootのGoal判断に使わない。通常受信と自律peer開始で同じRetrievalServiceを使い、どちらも今回の根拠を軽量Modelが短いqueryへ整えて検索する。固定的又は一般的な自律Event observationをqueryへ混ぜない。自律peer開始がContext Builderの空`memories`配列をComposerへ渡すだけの経路を残さない。
- HTTP 5xx、timeout、content-read上限は外部／Run制約であり、同じConversation中の同経路再試行、peer代行、Scheduled Taskの正当化にしない。HTTP 404、403、空検索、部分成功は同一視しない。
- `play` と `know-peer` は「相手に役立つ情報を届ける」ためでなく、Agent自身の遊び・承認欲求・相手への好奇心から選ぶ。相手の返答は義務化しない。
- Concernの単一active制約はRuntimeとDBで保証する。既存active Concernはmigration前に全てinactive化し、意味的根拠のない一件をcurrentとして選ばない。Concernを非active化する判断と新Concernの形成は同じ操作へ複合せず、形成処理の失敗は後続retryで回復する。通常のAgent Coreは`concern_list`/`concern_get`でConcernを選ばない。
- Composerには、新rootを作る前に、軽量LLMが今回の受信投稿又は自律peer開始の根拠から作る短いMemory検索queryで取得した少数のConversation Memoryを渡す。通常受信では同じ相手との直近最大4発話の短期対話viewも渡す。query生成は「何を思い出すべきか」という自然言語上の選別であり、投稿・Concern・Gate理由を機械的に連結しない。入力には元投稿、現在のConcern、Gate理由などRuntimeが確定した事実だけを渡し、出力は短い`query`だけにする。LLMへConversation ID、Memory ID、Goal、事実認定を出力させない。短期view以外の別Conversationの内容はMemory経由だけにし、Memory化されていない会話を直接検索・複写しない。query生成に失敗した場合だけ、元投稿又は現在Concernのfocusをfallback queryとして検索し、失敗を発話理由にしない。既存Goalとの類似度比較、skip、重複禁止の専用判定は置かない。同じGoalのrootが頻発する場合は、Memory保存・検索query・RAG・Composer入力のいずれかを診断する。単語一致で近接主題を決めず、少数候補へのRAGと軽量LLMを使い、数百回のLLM callや全件走査は行わない。
- stale active Conversationの扱いは、単なる経過時間で決めず、返信連鎖、最終Action、次の明確な自発分岐の有無を基に決める。

## Acceptance criteria

- [x] AC-118-1：Conversation Goalは `inquiry`、`share`、`play`、`know-peer` のいずれかのmodeと短いGoalを持ち、DBでは構造、Agent入力では自然言語viewとして扱われる。`tests/unit/conversation-goal.test.ts`、`tests/integration/persistence.test.ts`で確認。
- [x] AC-118-2：HTTP 5xx、timeout、読取り／予算上限は、同一Conversationでの同経路再試行、peer代行依頼、Scheduled Task化の根拠にならない。取得済み根拠があれば部分成功として判断できる。`tests/unit/tool-failure-view.test.ts`、`tests/system/tool-loop.test.ts`で確認。
- [x] AC-118-3：404、403、空検索、部分成功、外部サービス障害、Run制約は監査上区別でき、`web_list` / `web_page`を含むAgent向けTool ResultはHTTP code・raw errorを含まない共通の短い自然言語viewとして渡る。`tests/unit/tool-failure-view.test.ts`、`tests/unit/tools.test.ts`で確認。
- [x] AC-118-4：Agentごとにactive Concernは最大一件であり、通常のAgent Coreは一覧から選択しない。Experience IntegrationとReflectionは現在Concernを維持・進展・非active化でき、非active化後は`ConcernFormationModel`が新しい`focus`/`motiveKinds`を形成する。concern-formation Event、Experience Integration、Reflectionは同じ形成Modelを利用する。`tests/unit/concern-lifecycle.test.ts`、`tests/unit/experience-integration.test.ts`、`tests/integration/persistence.test.ts`で確認。
- [x] AC-118-4b：Concern一覧・ID指定取得・履歴ToolはRegistry、G3、Reflectionから削除する。G3とReflectionはIDなしの現在ConcernをRuntime入力として受け、inactive ConcernはDB / Debug監査だけに残す。`pnpm test`、`pnpm test:integration`、`pnpm test:system`で確認。
- [x] AC-118-4a：同じ話題の自律投稿と並行Conversationを許可する。通常受信と自律peer開始のComposerは、軽量LLMが今回の根拠から作るMemory検索queryでRAG取得したConversation Memoryを別Conversationの持続的な判断材料にする。通常受信では同じ相手との直近最大4発話の短期対話viewも、直前の流れと重複を扱うためだけに使える。短期view以外のMemory化されていない別Conversationは判断材料にしない。既存Goalとの類似度比較、skip、重複禁止の専用判定は置かない。`conversation_goal_compositions`の入力・結果監査から、同じGoalのrootが頻発する場合にMemory保存・検索query・RAG・Composer入力の不備を調査できる。
- [x] AC-118-5：peer/directとpeer/observedは、Goalを進める、Goalを終了する、自己動機のある別枝へ移る、を選べる。礼儀、同意、Tool失敗だけでは枝を作らない。`tests/system/observation-gate.test.ts`、`tests/unit/conversation-lifecycle.test.ts`で確認。
- [x] AC-118-6：`play` / `know-peer` の会話は、相手への有用性や共同研究の完遂を目的にせず、Agent自身の遊び、Feeling、相手への好奇心から開始・継続できる。`tests/unit/conversation-goal.test.ts`、`tests/unit/agent-prompts.test.ts`で確認。
- [x] AC-118-7：Tool結果・相手の反応に照らして、`curiosity` / `relief` 以外のFeelingカテゴリも同じ構造契約で選択でき、固定Action対応を導入しない。`tests/unit/domain-contracts.test.ts`、`tests/unit/agent-prompts.test.ts`で確認。
- [x] AC-118-8：schema migration、既存Conversationのmode移行方針、Debug UIの表示、一次仕様、要件、Architecture、overview、motivation、skill、prompt、schema description、test strategyが同期する。`drizzle/0061_strong_vapor.sql`〜`0063_closed_hawkeye.sql`、`tests/integration/persistence.test.ts`、`tests/unit/debug-ui.test.ts`で確認。
- [x] 差分が正の文書に反映され、上流への反映がすべて「反映済み」又は「不要」となっている。
- [x] `spec-analyze change` で CRITICAL / HIGH がない。`docs/work/analyze/2026-11-28-change-issue-118.md`を参照。

## Tests

- FR-20, FR-114：Web Toolの成功、空結果、403、404、5xx、timeout、読取り上限を分類し、Agent向けviewが自然言語で区別されること。
- C-06, C-10, FR-90, FR-94：意味のある別ConversationがMemory化される場合だけ、軽量LLMが作る短いqueryを通じてそのMemoryが後続のGoal ComposerでRAG取得されること。会話本文・Conversation表を直接検索して補完しないこと。受信起点と自律peer開始で同一のRetrievalServiceを使うこと。query生成が失敗しても、機械的fallbackで通常処理を継続できること。
- FR-21, FR-76, FR-87：外部制約を受けたpeer会話が無応答、話題転換、短い感情表現を選べ、再試行・代行依頼・自動予約へ機械的に進まないこと。
- FR-90, FR-91, FR-94：`inquiry` / `share` / `play` / `know-peer` のGoal作成、継続replyでの復元、通常受信と自律rootでの会話MemoryのRAG取得、Memory化されていない別Conversationを参照しないこと、同じGoalのroot頻発を`conversation_goal_compositions`監査から上流経路の不備として調査できることをUnit / System / Integrationで確認すること。
- NFR-8：Conversation mode、outbox、message対応、監査が同じtransactionで確定すること。
- NFR-21：active Conversation候補選択が上限付きであり、無制限なRAG / LLM呼出しを行わないこと。
- 実DB・実LLMの shiro / aka 検証では、部分成功を含むpeer会話がTool制約だけを会話Goalにせず、会話終了又は自己動機のある話題転換へ至ることを確認すること。

## 決定済みの詳細設計

- `active` は現在の唯一の動機、`inactive` は以前の関心である。`satisfied` / `abandoned` / `pending` はConcern statusとして持たない。
- Experience IntegrationのConcern targetは、現在activeな一件をRuntimeが束縛し、`keep` / `progress` / `deactivate`だけを判断する。Concern内容の新規生成は行わない。
- Reflectionも既存active Concernの維持・整理・非active化を扱う。新Concern本文を自ら出力しない。
- 新Concernの`focus` / `motiveKinds`は`ConcernFormationModel`が生成する。入力は`Self / Mood / 今回の経験 / 関連Memory / 必要なら旧Concern`、出力はこの二fieldのみであり、ID・status・理由・計画は出力しない。
- `concern-formation` EventはModelの利用者の一つである。Experience IntegrationとReflectionは新しいAgent Eventを作らず、同じModelを直接利用する。
- 既存active Concernはmigrationの事前scriptで全てinactive化する。次の形成処理で新しいactive Concernを作る。

## 実装・検証記録

- Conversation mode は開始時に固定し、Goalと同じConversationの正本として保存する。
- 新rootのComposerは、会話専用の一覧・履歴を直接読まず、Conversation Memoryを既存RetrievalServiceで取得する。検索queryは軽量LLMが今回の根拠から生成し、失敗時だけ受信投稿又は現在Concernのfocusへfallbackする。
- 即時commit層のLifecycle Modelが `continue | complete | abandon` を決め、`no-external-action`だけでは閉じない。判定失敗は `continue` とする。
- Conversation Goal / mode はExperience Integrationへ渡し、会話経験を検索可能なMemoryとして残すかの意味判断にだけ使う。
- `pnpm typecheck`、`pnpm lint`、unit 342件、実テストDB integration 79件、system 69件、evaluation 15件を通過した。

### 完了時の検証（2026-11-29）

- `pnpm typecheck`、`pnpm lint`、`pnpm test`（49 files / 343 tests）、`pnpm test:integration`、`pnpm test:system`（11 files / 69 tests）、`pnpm test:evaluation`（2 files / 15 tests）、`trace_check.py --root .`（ERROR 0）を通過した。
- `LIVE_SHIRO_EXPERIENCE_INTEGRATION_REPLAY=true pnpm exec vitest run --config vitest.live.config.ts tests/live/ollama-experience-integration-replay.test.ts` を実DBのshiro完了Runと構成済みOllamaで実行し、成功した。replayはDBへ書き込まない。
- 過去Runの廃止済みConversation modeはExperience Integrationの任意補助入力として除外する。Event Experience / Memory統合の正本を旧modeで失敗させないことを `tests/unit/experience-integration.test.ts` で確認した。
- 最終独立レビューは実行枠上限で完走できなかった。既存の独立仕様レビュー（`docs/work/analyze/2026-11-28-change-issue-118.md`）と、完了時の仕様・差分・テスト再照合で補完した。

### Debug UI 補完（2026-11-29）

- OverviewのConversation表示を、mode codeではなく自然言語の会話の向き、Goal、status、message数、開始・更新時刻へ整形した。
- Event詳細にConversation Goal Composerの結果（source、Goal、mode、model call数、retrieval数、失敗）を追加した。promptや内部思考は表示しない。
- 単一active Concernの表示を`Active Concerns`から`現在の Concern`へ変更し、inactive Concernは詳細監査に残した。
- `tests/unit/debug-ui.test.ts`、`pnpm typecheck`、変更ファイルのESLintで確認した。

これらは `conversations` / `conversation_goal_compositions` / Event Experience の正本と、Conversationの開始・終了挙動を変更するため、実装詳細ではなく設計判断としてユーザー確認を要する。

## 追加決定（2026-11-28）

- Conversation `mode` は Goal と同様に開始時に固定し、同一Conversation中では変更しない。modeを変える別枝は別Conversationとして開始する。
- Conversation Goal / mode は Experience Integration の入力に渡してよい。会話経験をMemoryとして残すかの意味判断に使うが、Conversation表の内容をMemoryへ複写しない。
- 新rootについて既存Goalとの類似度比較、skip、重複禁止の専用判定は増やさない。保存済みConversation Memoryを、軽量LLMが作るqueryで既存RetrievalServiceから取得し、そのMemoryを入力にComposerがGoalを作る。Memory化されていない会話は判断材料にしない。同じGoalのrootが頻発した場合は、Memory保存・検索query・RAG・Composer入力の不備として診断する。
- Conversation lifecycle は第三の層にしない。即時 commit 層の `ConversationLifecycleService` が、Goal / mode / 今回の発話 / Agent Core Actionを入力として軽量LLMから `continue | complete | abandon` を得る。`PostgresRuntimePersistence` はLLMを呼ばず、決定済みtransitionを Event / Run / Outbox と同じtransactionで保存する。Experience Integrationはその後、会話経験のMemory等への統合だけを担う。
- `no-external-action` はConversation終了の機械的根拠にしない。Lifecycle Model が終了を判断できない・失敗した場合は `continue` を採る。
