---
created_at: 2026-11-29
status: done
type: change
plan: []
requirements: [FR-65, NFR-20, NFR-23]
requires: agent
---

# 122 通常Ollamaの構造化出力をfunction callingへ統一する

## Background

Conversation Goal Composerは実aka設定で、`format`によるJSON Schema指定時に`mode`のenum・必須fieldを安定して守れなかった。一方、同じschemaを`withStructuredOutput(..., { method: "functionCalling" })`へ渡す実aka試験ではcomposeとrepairが有効なGoalを返した。

実装を横断確認すると、DeepAgent/G3/Reflectionは既にstructured-output Tool argumentsを使うが、直接`ChatOllama.invoke()`する構造出力には`format`＋本文JSON parseが残っている。対象はObservation Gate、Peer Initiation Gate、Conversation Lifecycle、Concern Formation / Impact / Normalization、Conversation Memory Query、Experience Integration、Prediction、Web Summaryである。

## Dependencies

なし。

## 差分

| 種別 | ID | 内容 | 文書 |
|---|---|---|---|
| MODIFIED | FR-65 | 通常Ollamaの構造出力をfunction callingへ一本化する | `docs/D2/REQUIREMENTS.md` |
| MODIFIED | NFR-23 | 本文JSON parseではなくfunction argumentsだけを構造候補として受理する | `docs/D2/REQUIREMENTS.md` |
| MODIFIED | NFR-20 | function callingでもdescription付きschemaを渡す | `docs/D2/REQUIREMENTS.md` |

## 影響範囲

| 場所 | 内容 | 対応 |
|---|---|---|
| `src/infrastructure/agent/*-model.ts` | 通常Ollamaの小さな構造化出力 | function callingへ移行する |
| `src/infrastructure/agent/*-harness.ts` | 直接Ollamaの構造化判定・統合・要約・予測 | function callingへ移行する |
| `model-json-parser.ts` | 直接構造出力での本文JSON parse | 全移行後に未使用経路を削除する |
| `model-output-normalizer.ts` | unknown fieldの射影と厳密schema検証 | function argumentsに対して継続利用する |
| DeepAgent / G3 / Reflection | tool argumentsを使う既存経路 | 変更しない |
| live / contract tests | 実Ollamaでschema・repairを検証する | 代表経路と共通helperを追加・更新する |

## Scope

- 通常Ollamaのobject / array構造出力を、名前付きfunction toolのargumentsから受ける。
- function toolには`modelOutputJsonSchema`を渡し、既存のunknown field除去後に厳密なZod schemaを検証する。
- function呼出しがない、引数が不正、必須fieldが欠落する場合は、既存のrepairまたは失敗契約を維持する。
- 直接構造出力で使われなくなった本文JSON parserと「JSON objectだけを返す」promptを削除又はfunction callingに合わせて更新する。
- テキスト出力（外部発話、Web本文そのものなど）は構造化出力へ変換しない。

## Out of scope

- DeepAgent / G3 / Reflectionのtool strategy契約変更。
- schema field・domainの意味変更。
- LLMを使わない決定論的処理のfunction calling化。

## 上流への反映

| 文書 | 反映内容 | 状態 |
|---|---|---|
| `docs/D2/REQUIREMENTS.md` FR-65 / NFR-20 / NFR-23 | function callingの統一契約 | 反映済み |
| `docs/D2/ARCHITECTURE.md` ADR-20 | 通常Ollamaの構造出力経路 | 反映済み |
| `spec/personal-agent-implementation-design-v2.md` | Agent Core構造化出力の経路 | 反映済み |

## Acceptance criteria

- [x] FR-65：通常Ollamaの全構造出力が`withStructuredOutput(..., { method: "functionCalling" })`を使い、`format`又は本文JSON parseを受理経路に残さない。
- [x] NFR-23：function argumentsは未知fieldを破棄後にschema検証し、必須field・型・enum・制約の不正はrepair又は失敗となる。
- [x] NFR-20：移行する全schemaにfield descriptionが残る。
- [x] 既存のrepair / timeout / failure監査の意味を変更しない。
- [x] typecheck、lint、unit / system / representative live Ollama testsが成功する。

## Tests

- FR-65：代表的な通常Ollamaのcompose・gate・integration・predictionがfunction callingの引数から有効な構造を返す。
- NFR-23：余分な引数は破棄し、必須field又はenumの不正はrepair又は失敗となる。
- NFR-20：function schemaに各field descriptionが含まれる。

## 実装メモ

- `ollama-structured-output.ts`を通常Ollama構造出力の唯一のfactoryとして追加した。全経路はplain JSON Schemaをfunction parametersへ渡し、Runtime側の既存`normalizeModelOutput`でunknown fieldを落としてからstrict schemaを検証する。
- Observation Gate、Peer Initiation Gate、Conversation Goal / Lifecycle、Concern Formation / Impact / Normalization、Conversation Memory Query、Experience Integration、Prediction、Web Summary、評価器を移行した。本文JSON parserとそのunit testを削除した。
- 検証：`pnpm run typecheck`、`pnpm run lint`、`pnpm run test`、`pnpm run test:system`が成功。実aka設定でConversation Goal（compose / repair）とObservation Gateが成功した。Experience Integrationの本番DB replayは、保存データを実LLMへ送る外部送信として実行環境が拒否したため実行していない。
- 仕様照合：`docs/work/analyze/2026-11-29-change-function-calling-structured-output.md`。CRITICAL / HIGHはなし。
- 独立レビュー：`docs/work/reviews/2026-11-29-issue-122.md`。旧AC-24とJSON本文を要求するpromptをfunction calling契約へ修正した。
