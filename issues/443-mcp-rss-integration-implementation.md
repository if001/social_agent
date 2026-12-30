---
created_at: 2026-12-30
status: done
type: change
plan: []
requirements: [FR-33, FR-34, FR-35, FR-37, FR-114, FR-132, FR-133, NFR-4, NFR-5, NFR-13, AC-41, AC-42]
requires: agent
---

# 443 MCP接続とRSS購読Toolを実装する

## Background

Issue 441でMCP接続とRSS購読Toolの詳細設計（DD-05）を、Issue 442でRSSの利用場面を方向性のある探索に限定する方針を定めた。本Issueはその設計に従い、汎用MCP Client、alphaXivの初期接続設定、RSS/Atom読み取りToolを実装する。

## Dependencies

- Issue 441（done）
- Issue 442（done）

## Scope

- `config/mcp-servers.yaml`の読み込みschemaと、認証情報を環境変数から解決する処理を追加する。
- Streamable HTTPのMCP Clientを実装し、initialize、tools/list（cursor pagination）、tools/call、session、ephemeral streamの応答処理を扱う。
- Tool descriptorのJCS正規化・SHA-256承認、allowlist、安定alias、起動・discovery timeout、応答上限制御を実装する。
- MCP Toolを既存`RegisteredTool`と`ToolRegistry`へ登録し、既存の結果投影・Experience Integration・監査に接続する。
- alphaXivの初期設定例（読み取り系3 Tool）を用意する。APIキーは環境変数で扱う。
- RSS 2.0、RSS 1.0（RDF）、Atom 1.0の読み取りTool `feed_list`、`feed_read`を実装する。
- `RSS_FEED_URLS`（JSON文字列配列）と`RSS_FEED_MAX_RESPONSE_BYTES`を設定へ追加し、`.env.sample`へHacker Newsとはてなブックマークの初期値を追加する。
- Hacker News専用実装は作らず、両購読先を設定で扱う。
- RSSのURL/redirect/DNS/XML/応答サイズ境界、方向性のある利用場面のTool説明を実装する。
- Unit / Contract / Integration testを追加する。

## Out of scope

- MCP write Tool、prompt/resource、sampling、elicitation、roots
- GitHub MCP Server、コード系MCP
- G3・ReflectionからのMCP利用
- stdio MCP
- RSSの自動polling・自動Event化
- 新しいConcern/idle会話アルゴリズム
- 実在のAPIキーや秘密値のコミット

## Implementation notes

- 既存のToolRegistry契約を変えずにMCP/RSSを登録する。必要な場合だけ、結果policyの`content-read`と自然言語投影の制限を共通helperで補う。
- Tool descriptor hashの計算は、name / description / inputSchemaをJCSでcanonicalizeし、UTF-8 SHA-256にする。
- `allowedTools`はServerのTool説明とschemaを人から見える形でacceptしたものだけを登録する。適用するModel-facing Tool aliasは`mcp_<serverId>_<readable>_<digest>`で、64文字・小文字英数字と`_`に限定する。
- 秘密値はlog・監査・モデル結果に含めない。ServerがBearer値を反射した場合も既知の秘密値を`[REDACTED]`にする。
- 初期のalphaXiv設定例は認証情報未設定時に安全に無効化されるようにし、実 credential を文書・設定へ書かない。
- RSS取得は設定済みHTTPS購読先だけを対象にし、private/loopback宛て、DNS rebinding、クロスオリジンredirect、XXE等を拒否する。
- RSS/Atom取得結果は既存Web Toolの検索・本文取得を置き換えない。取得だけを契機にEventやMemoryを自動作成しない（通常のTool結果Experience Integrationは維持）。
- 利用場面の判断はAgentの意味判断とTool説明で行い、Event種別や文字列一致による機械的なTool公開制御を追加しない。

## Acceptance criteria

- [x] AC-443-1: 設定で追加したMCP ServerのallowedToolだけが、承認descriptor hashと安定aliasを確認して登録される。
- [x] AC-443-2: MCP Clientがinitialize、空ClientCapabilities、tools/list pagination、tools/call、session、AbortSignal/timeout、応答byte上限、`isError`を扱う。
- [x] AC-443-3: 接続・認証・discovery失敗はServer単位で隔離され、Agentの通常起動を停止させない。
- [x] AC-443-4: MCP Toolが既存ToolRegistryの入力検証、call上限、冪等性、結果投影、自然言語view、Experience Integration、監査を通る。
- [x] AC-443-5: alphaXivの初期設定例が読み取り系3 Toolと環境変数認証を扱い、alphaXiv専用実行経路を持たない。
- [x] AC-443-6: `feed_list`と`feed_read`が設定済みRSS/Atom購読先を扱い、RSS 2.0・RSS 1.0・Atom 1.0を解析し、JSON配列の`RSS_FEED_URLS`から追加できる。
- [x] AC-443-7: RSSのHTTPS、userinfo/秘密query、public IP、DNS rebinding、redirect、XML entity、応答byte上限を守る。
- [x] AC-443-8: RSS Tool説明が方向性のあるConcern探索・idle時のテーマ調査・話題作りに使い、自由探索や一般検索に使わないことを示し、既存Web Toolとの役割を維持する。
- [x] AC-443-9: MCP/RSSの成功結果が文字数上限・切り詰めsignalを持ち、run budgetと自然言語投影の境界を守る。
- [x] AC-443-10: 関連Unit / Contract / Integration test、`tsc --noEmit`、`trace_check`、新しい文脈のレビュー、`spec-analyze change`が完了する。
- [x] AC-443-11: 秘密値が設定・log・監査・モデル結果へ出ないことをtestで確認する。
- [x] AC-443-12: 実装前に設計文書の要件・設計を満たす範囲だけを変更し、設計の範囲外や新しい利用場面を追加していない。

## Tests

- FR-132、AC-41: MCP設定・allowlist・descriptor hash・alias・initialize・pagination・timeout・schema変換・失敗隔離・capability境界をUnit / Contractで確認する。
- FR-133、AC-42: RSS 2.0/RSS 1.0（RDF）/Atom 1.0、購読先設定、URL/redirect/DNS/XML/byte上限、自動Eventなし、Tool説明の利用場面をUnit / Integrationで確認する。
- FR-33、FR-34、FR-35、FR-37、FR-114: 既存ToolRegistryとの契約、説明・schema、入力検証、予算、冪等性、自然言語結果投影、監査を確認する。
- NFR-4、NFR-5、NFR-13: 登録上限・Context予算、Run deadline・call上限、秘密情報の非表示を確認する。

### 完了記録

- 実装: 汎用Streamable HTTP MCP Client（initialize / tools/list cursor pagination / tools/call / session / empty ClientCapabilities / capability境界 / timeout / byte上限 / JSON-RPC再帰を含む）、descriptor JCS+NFC SHA-256承認・allowlist・安定alias、`config/mcp-servers.yaml` のserver単位隔離、MCP結果の既存ToolRegistry登録・redaction・Experience Integration・監査を追加した。
- alphaXivの初期設定例は `config/mcp-servers.yaml` に3つの読み取りTool（discover_papers / lookup_paper / get_paper_content）と `ALPHAXIV_API_KEY` 参照を置いた。実credentialがないためdescriptor hashはゼロのplaceholderで、未承認Toolは登録されない。`ALPHAXIV_API_KEY` 設定後にlogの `observedDescriptorSha256` を確認して置き換えるまで有効にならない。
- RSS/Atom: `feed_list` / `feed_read`、RSS 2.0・RSS 1.0 RDF・Atom 1.0、`.env.sample` のHacker News / はてなブックマーク初期設定、JSON配列設定、不正URLの個別除外、HTTPS・userinfo・秘密query・public IP・DNS pin・同一origin HTTPS redirect・XML構文/entity・応答byte上限を追加した。RSSは通常ToolでEvent/Memoryを自動作成しない。
- 結果上限: MCP/RSS共通のRun予算 `ModelResultBudget` を追加し、切り詰めsignal（originalCharacters / omittedCharacters / sha256）を実モデル結果と同予算へ含めた。予算残量がsignalにも満たない場合は取得前に `LIMIT_EXCEEDED` にし、rawは監査へ保存される。同一Runの並行呼び出しは `ModelResultBudget.exclusive` で直列化した。
- 統合: `createBotComposition` は起動時にMCP discoveryをawaitし、base tools・RSS tools・MCP toolsをひとつの `ToolRegistry` に登録する。RSSはMCPではなく通常Tool、MCPはalphaXiv固有経路を持たない。
- テスト: `tests/unit/mcp-tools.test.ts`（14）、`tests/unit/feed-tools.test.ts`（9）、`tests/unit/config-lifecycle.test.ts`（23）、`tests/contract/mcp-rss-tool-contract.test.ts`（1）、`tests/integration/mcp-rss-composition.test.ts`（1）、`tests/system/mcp-rss-tool-loop.test.ts`（1）。MCPはUnit / Contract / Integration / System、RSSはUnit / Contract / Integration / Systemで確認した。
- 検証（最終HEAD）: `npx tsc --noEmit` 成功。Unit全suiteは76 file中1 fileのみ失敗、561 test中558 passed / 3 failed。3件はmain 29387097由来の既存 `tests/unit/agent-core-procedure.test.ts` 失敗で、基準main b75b7604でも再現した。System全suite 16 file・92 passed、Integration全suite 22 file・174 passed、Evaluation 3 file・10 passed。`trace_check` はERROR 0 / WARN 0 / INFO 48、`git diff --check` 成功。新規・変更ファイルのeslintは既存の`bot-composition.ts` `substrateViewRef` prefer-const以外にerrorなし（既存mainでも同じ）。
- レビュー: `docs/work/reviews/2026-12-30-443.md`。独立レビューとspec-analyzeを複数回行い、未解決のCRITICAL/HIGH/MEDIUMは順次実装で解消した。最終の並行budget修正後、subagent再実行はACCOUNT_QUOTAで不可だったため、同じ指摘に対するfocused test・full unit/system/integration・ttsc・trace_checkをleadが再実行して確認した。
- 分析記録: `docs/work/analyze/2026-12-30-443-change.md`（最終状態: CRITICAL 0 / HIGH 0 / MEDIUM 0 / LOW 0。最終直列化修正はquotaのため独立再実行ではなくlead検証）。
- マージ: このIssueの完了後にmainへ `--no-ff` mergeする。
