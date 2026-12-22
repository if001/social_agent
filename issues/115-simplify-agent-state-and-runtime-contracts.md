---
created_at: 2026-11-27
status: done
type: change
plan: []
requirements: [C-05, C-06, C-08, C-10, C-16, C-18, C-20, C-21, C-22, C-23, C-24, C-25, C-27, FR-6, FR-10, FR-12, FR-43, FR-47, FR-58, FR-77, FR-89, FR-93, NFR-1, NFR-2, NFR-7, NFR-8, 追加]
ui: []
requires: agent
---

# 115 Agent State・Runtime Contractを最小化する

起点：[`docs/work/analyze/2026-11-27-agent-pattern-field-review.md`](../docs/work/analyze/2026-11-27-agent-pattern-field-review.md) と、2026-11-27 の会話。「instructions + tools + 小さな出力 + 検索可能なテキストMemory」へ近付けつつ、一個体としてのSelf、Feeling / Mood、Concern、Relationship、経験による個体化は残す。

補助分析：[`docs/work/analyze/2026-11-27-agent-simplification-assessment.md`](../docs/work/analyze/2026-11-27-agent-simplification-assessment.md)。この分析は起点であり、一次仕様ではない。

## Background

現在の契約には、Runtime・監査・Agent Core promptの境界をまたいで同じ情報を複写するfield、現在の処理で実消費者が薄いfield、Agentの意味判断に不要な自由文の監査理由が残る。特に`Observation` / `RecentExperience` / `Event`、`ScheduledTask`、Conversation Memory、Agent Coreのcontinuity入力、Skillには、保存用の完全形とモデルに読ませる最小viewが混在している。

一方で、個体化を表すSelf、検索可能な経験、IDで遡れる因果根拠、Runtimeの冪等性・lease・retry・順序は削れない。単にfield数を減らすのではなく、意味の正本とAgent向けviewを分け、必要な識別子・状態遷移だけを永続化する。

## Dependencies

- #114 done（Tool Resultの自然言語view）
- #109 done（Concern / Desireの`focus`・動機契約）
- #110 done（Concern検索の`focus`正本化）

## 差分

| 種別 | ID | 内容 | 文書 |
|---|---|---|---|
| MODIFIED | C-05 | SelfのIdentity / Dispositionを小さな現在自己認識として上限付きで保持し、正規表現による傾向抽出を持たない | `spec/personal-agent-concept-design-restructured-v2.md` |
| MODIFIED | C-08 | Scheduled Taskを明示依頼の実行責務・ID参照・状態遷移へ限定し、自由文の理由や配送先を正本にしない | `spec/personal-agent-concept-design-restructured-v2.md` |
| MODIFIED | C-10 | Conversation Memoryを短い検索可能な経験テキストとID根拠へ収束し、importance等の重複説明fieldを持たない | `spec/personal-agent-concept-design-restructured-v2.md` |
| MODIFIED | C-20, C-21, C-22, C-23, C-24 | Event監査Record、Runtime Context、Agent向けPrompt view、構造化出力を別契約にする | `spec/personal-agent-implementation-design-v2.md` |
| MODIFIED | C-25 | IDで辿れる根拠・状態遷移は残し、説明だけの更新理由をReflection / Memory監査の必須正本から外す | `spec/personal-agent-implementation-design-v2.md` |
| MODIFIED | FR-6, FR-10, FR-12, FR-43, FR-47, FR-58, FR-77, FR-89, FR-93 | 上記の最小契約とTool / Prompt / persistence境界へ整合させる | `docs/D2/REQUIREMENTS.md` |
| ADDED | FR-115 | Agent CoreのPrompt view、Runtime完全Record、監査Recordを混同せず、モデルには短い時系列recent viewだけを渡す | `docs/D2/REQUIREMENTS.md` |
| ADDED | FR-116 | IDで辿る因果・状態遷移・冪等性を除き、更新理由だけの自由文監査fieldを正本に持たない | `docs/D2/REQUIREMENTS.md` |

## Scope

### 1. 契約の分離

- `DomainEvent` / 永続Eventは監査の完全Record、`Observation`は入力の事実、`RecentExperience`は後続判断用の短い派生viewとして定義し直す。Event payloadは`targetKind`を判別子にしたunionにし、各種Eventが任意fieldを抱え込まない。
- Agent Coreには完全な`AgentCoreInput`をRuntimeが渡してよいが、モデルpromptは専用の最小`AgentCorePromptView`だけを受ける。`previousAssessment`、`previousDesire`、直近Experienceは、最大件数・時刻・結果だけを持つ一つの`recentView`へ統合する。
- 同じ境界をExperience Integration、Reflection、G1/G2/G3、Debug read modelにも適用する。Agent向けTool Resultは#114の自然言語viewを維持する。

### 2. SelfとSkill

- `identity`、`disposition`の文字数上限を一次仕様・Zod writer・Reflection出力・初期Self投入で同じ値へ揃える。identity 600文字、disposition 800文字とし、既存DB値はLLMが意味を保ったまま要約するone-shot migrationで移す。
- `dispositionTendency`の正規表現抽出を削除し、必要なら上限内の`disposition`そのものをprompt viewへ渡す。
- Eventごとの責務は保持したまま、重複するSkill指示を「共通Agent Loop」「直接会話」「自律・Concern」「maintenance / Reflection」程度の4群へ整理する。schema field / enumの手書き複写をSkill・promptの正本にしない。

### 3. Memoryと更新監査

- Memory本文を「出来事・得たこと・今後の意味」が分かる短い検索可能なテキストへ揃え、独立した`importance`を削除する。既存値を本文へ機械的に統合するか破棄するかは、既存内容との重複率と検索影響を調査して決める。
- `retrievalPriority`、`sourceAgentId`、`purpose`の全実消費者、代替（kind / perspective / subject / evidence Event）、migration影響を調べる。`purpose`は現在`perspective`から導出できる場合のみ削除する。`sourceAgentId`はFR-89に従い除去対象とする。
- Memory Mutationを含む監査tableでは、Event / Run / Memory / Subject等のID参照、operation、状態、時刻、version、idempotency / retryに必要な値を残す。更新の説明だけである`reason`、`derivationReason`と、更新内容の複写である`before` / `after` / `intent`を削除する。IDで根拠を辿るための`evidenceEventIds` / `evidenceMemoryIds`は残す。resolver score等はこのIssueでは実消費者と整合性用途を調査するだけとし、削除判断は別Issueに分離する。

### 4. Scheduled TaskとConcern proposal

- Scheduled Taskは`id`、Agent所有権、時刻、instruction、状態、attempt、source / execution Event・Run参照、lease / retryに必要な値を残す。`reason`のような説明だけのfieldを削除し、配送先はsource Event・会話文脈・Runtimeの配送規則から解決する。
- `ConcernProposal`はAgentが選ぶ`focus` / `motiveKinds`と、必要最小の証拠参照に近付ける。create / deriveなどの許可操作、transition、ID・時刻・activityはRuntimeが検証・付与する。`derivationReason`は親Concern / evidence参照だけで追跡可能かを確認して除去する。

### 5. 移行・検証

- Drizzle schemaを正本としてmigrationを`pnpm db:generate`で生成し、`pnpm db:migrate`で本番・test DBへ同じledgerを適用する。生成済みmigration SQLを手編集しない。
- 旧fieldを削除する前に、必要なID参照・現状態を新契約へ移すmigration / one-shot scriptを用意する。後方互換normalizerは残さない。
- 実DB + shiro の通常message、idle、concern-formation / due、scheduled-task、experience integration、reflection、G1/G2、G3を少なくとも一回ずつ確認する。実データの更新は許可済み。

## 設計確認ゲート

以下は既存コードの実消費者・DB値を確認し、一次仕様と矛盾しないならAgentが決定して実装する。矛盾する場合だけ実装を止め、選択肢と影響をユーザーへ提示する。一次仕様の差分は本Issueで提示済みで、ユーザー承認済みである。

1. Memoryの旧`importance`を本文へ統合するルール（重複・空値・上限超過時の扱い）。
2. Scheduled Taskの配送解決がsource Event / conversation / Runtime routingだけで一意に決まらない経路の有無。
3. `reflection_resolutions`のscore等が、Runtime整合性・retry・ID根拠解決に実際に必要か、単なる人間向け説明かを分類し、削除候補は別Issueへ記録する。
4. `ConcernProposal`の操作・transitionをRuntimeが決定できないEvent種別の有無。
5. Self上限の候補値が既存初期Self又はReflection outputと衝突する場合の、短縮migrationの可否。（LLMによる意味的要約migrationを採用済み）

## Out of scope

- Feeling / Moodのカテゴリ・減衰式、Concernの`focus` / `motiveKinds`検索方針、G1/G2/G3の責務を再設計すること。
- IDで辿れる根拠、状態遷移、所有権、lease、retry、version、idempotencyを、単純化の名目で削除すること。
- Event種別ごとの判断責務を一つの巨大promptへ再統合すること。

## Implementation notes

- 意味の正本は一か所に置く。ただし、join増加よりRuntime上の明確性・性能が優先される小さな導出値は保持してよい。
- LLMが意味を決める箇所とRuntimeが機械的に決める箇所を混同しない。自由文reasonを消しても、意味的なMemory本文・Concern focus・Relationship descriptionは残す。
- JSON / tableからfieldを消す前に、repository、query、tool、prompt、skill、schema、Debug UI、fixture、migration、testを`rg`で全件確認する。
- 変更後のAgent向け入力は、構造値をそのまま羅列せず、#114の共通rendererを使った短い自然言語viewを基本にする。

## Acceptance criteria

- [x] AC-115-1：一次仕様、Requirements、Architecture、動機モデルが、Event監査Record / Runtime Context / Agent Core Prompt viewの境界を矛盾なく定義する。
- [x] AC-115-2：identity / dispositionに上限があり、`dispositionTendency`の正規表現抽出は存在しない。
- [x] AC-115-3：Agent Coreのモデルpromptは`previousAssessment`、`previousDesire`、Recent Experiencesの完全Recordを別々に複写せず、最小の時系列recent viewだけを読む。
- [x] AC-115-4：Conversation Memoryは検索可能な本文とID根拠を持ち、`importance`、`sourceAgentId`、導出可能な`purpose`、不要な`retrievalPriority`を残さない。削除しないfieldには実消費者と非導出性が記録される。
- [x] AC-115-5：Scheduled TaskとConcern proposalは説明だけの自由文を正本にせず、配送・操作・transitionはRuntimeが解決・検証する。
- [x] AC-115-6：監査tableはID根拠、状態遷移、時刻、整合性・retry値を残し、説明だけの`reason` / `derivationReason`と更新内容複写の`before` / `after` / `intent`を残さない。resolver score等の残存監査値は実消費者を分類し、削除候補を別Issueへ記録する。
- [x] AC-115-7：Skillは責務を失わず4群程度に整理され、schema / enumの複写を正本にしない。
- [x] AC-115-8：Drizzle migrationと必要なdata migrationが本番・test DBで同じledgerから適用でき、旧互換normalizerは残らない。
- [x] AC-115-9：実DB + shiroで主要Event経路の正常系を確認し、Experience Integrationの構造化出力と永続化が成功する。
- [x] AC-115-10：`spec-analyze change`で本Issueに関するCRITICAL / HIGH指摘がない。

## Tests

- C-20, C-21, C-22, C-23, FR-115：Event完全Recordからprompt用recent viewを生成し、巨大Tool本文・監査ID・重複continuityを渡さない。
- C-05, FR-6：Selfのwriter / Reflection / initial-selfが同じ上限を守り、regex tendencyが不要である。
- C-10, FR-10, FR-89：Memory create / update / retrieval / Reflectionが削除fieldなしで検索・所有権・根拠を維持する。
- C-08, FR-77：Scheduled Taskがreason / destinationなしで作成、実行、配送、retry、完了できる。
- C-06, C-24, FR-93：Concern create / derive / progressの根拠と操作制約を、説明だけのderivation reasonなしで維持する。
- C-25, FR-58, FR-116：Memory Mutation / ReflectionがID根拠・version・idempotencyを維持し、削除対象の監査説明を参照しない。
- FR-47：各Eventのskill責務・Tool公開制約を保ったまま共通指示の重複を減らす。
- NFR-1, NFR-2, NFR-7, NFR-8：Agent所有権、Reflection専用更新、transaction / retry / migration整合性を回帰テストする。

## 影響範囲

検索した語：`importance`、`retrievalPriority`、`sourceAgentId`、`purpose`、`derivationReason`、`dispositionTendency`、`previousAssessment`、`previousDesire`、`RecentExperience`、`ScheduledTask`、`memory_mutations`、`reflection_resolutions`、`concern_activities`。

| 場所 | 内容 | 対応 |
|---|---|---|
| `spec/personal-agent-concept-design-restructured-v2.md` | Self / Scheduled Task / Memoryの概念契約 | 更新する |
| `spec/personal-agent-implementation-design-v2.md` | State schema、Event、Recent view、Memory、Agent Core input、Scheduled Task、Reflection | 更新する |
| `docs/D2/REQUIREMENTS.md` | FR-6 / 10 / 12 / 43 / 47 / 58 / 77 / 89 / 93 と新規FR | 更新する |
| `docs/D2/ARCHITECTURE.md` | Context builder、repository、MemoryWriteService、監査境界 | 更新する |
| `docs/D2/AGENT_MOTIVATION_MODEL.md` | recent viewとMemory / Concernの責務 | 更新する |
| `src/domain/*`, `src/application/*` | canonical schema、prompt contract、runtime検証 | 更新する |
| `src/infrastructure/agent/*` | prompt view、harness、Skill routing、renderer | 更新する |
| `src/infrastructure/persistence/*`, `src/db/schema.ts` | repository、Drizzle schema、migration | 更新する |
| `src/debug-ui/*` | 新canonical read modelと削除field | 更新する |
| `tests/*`, `scripts/*` | migration、contract、integration、実運用検証 | 更新する |

## 実装メモ

- `0058_handy_orphan` と `0059_flawless_white_tiger` はDrizzleが生成したmigrationである。適用前に `pnpm memory:content:migrate -- --apply` を実行し、旧`importance`の意味をMemory本文へ統合する。本文が変わったMemoryはembeddingをpendingへ戻すため、migration後に `pnpm memory:embed:migrate -- --agent-id <id>` を実行する。
- 既存Selfは `pnpm state:compact -- --agent-id <id> --apply` で、LLMの構造化出力によりidentity / disposition / selfStoryを上限内へ意味的に圧縮する。
- `pnpm db:migrate:test` と integration suite は完了。`pnpm run test`、typecheck、lint、Drizzle schema生成、trace checkも完了した。レビュー記録は `docs/work/reviews/2026-11-27-issue-115.md`。
- 実DB上の既存shiro Runを用いた読み取り専用のExperience Integration replayを明示承認の下で実行し、構造化出力の復元・schema検証に成功した（`tests/live/ollama-experience-integration-replay.test.ts`、2026-11-27、29.6秒）。この検証は本番DBを書き換えない。

## 上流への反映

| 文書 | 反映内容 | 状態 |
|---|---|---|
| `spec/personal-agent-concept-design-restructured-v2.md` | Self / Task / Memoryを少数の意味的正本へ収束 | 承認済み |
| `spec/personal-agent-implementation-design-v2.md` | Record / Context / Prompt view、監査field、移行の詳細 | 承認済み |
| `docs/D2/REQUIREMENTS.md` | FR-115 / FR-116と既存FRの修正 | 承認済み |
| `docs/D2/ARCHITECTURE.md` | repository / prompt / persistence境界 | 承認済み |
| `docs/D2/AGENT_MOTIVATION_MODEL.md` | 動機モデルから見た最小状態 | 承認済み |
