---
created_at: 2026-12-30
status: done
type: change
plan: []
requirements: [FR-33, FR-34, FR-35, FR-37, FR-114, FR-132, FR-133, NFR-4, NFR-5, NFR-13, AC-41, AC-42]
requires: agent
---

# 441 MCP接続とRSS購読Toolの詳細設計を追加する

## Background

2026-12-30の設計相談で、外部読み取り機能の初期対象を次に絞った。

- MCPは汎用Client層として接続先を追加できるようにし、最初の接続先をalphaXivとする
- Hacker News / RSS系はMCPではなく、通常の読み取りToolとして追加する
- コードAgentではないため、GitHub MCP Serverやコード・開発者支援系MCPは今回の対象外とする
- RSS購読先はHacker Newsとはてなブックマークを初期設定とし、環境変数などから追加できるようにする
- これらのToolはAgentが自律的に選んで使う観察材料であり、毎ターン自動投入する入力にはしない

この判断と設計を、実装Issueが参照できる詳細設計として残す。

## Dependencies

- なし

## Scope

- `docs/D2/detailed-design/external-tool-connections.md`にDD-05を追加する。
- MCP Clientの汎用接続、設定、Tool登録、実行、権限、失敗時、監査、秘密情報、結果投影を設計する。
- alphaXivの初期接続設定と読み取り系Toolの許可範囲を設計する。
- RSS/Atom購読Toolを通常Toolとして設計し、既存Web Toolとの役割分担を定める。
- `docs/D2/ARCHITECTURE.md`のTool実行からDD-05へ参照を追加する。
- `docs/D2/DOCUMENTATION_PLAN.md`の詳細設計一覧へDD-05を追加する。
- MCPとRSSの外部読み取り能力をFR-132、FR-133、AC-41、AC-42として要件へ追加する。
- `docs/D2/TEST_STRATEGY.md`に新規要件の実装時テスト方針を追加する。

## Out of scope

- MCP Client、Tool adapter、RSSパーサ、設定schemaの実装コード
- `.env.sample`、`config/mcp-servers.yaml`、実際のAPIキー・購読URLの追加
- 実際のalphaXiv接続、Hacker News・はてなブックマークの実取得
- GitHub MCP Server、コード・開発者支援系MCP
- MCPのwrite Tool、MCP prompt/resourceの利用、sampling、elicitation、roots
- G3・ReflectionからのMCP利用

## 差分

| 種別 | 内容 | 文書 |
|---|---|---|
| ADDED | DD-05: 外部読み取りTool接続の詳細設計（MCPとRSS/Atom） | `docs/D2/detailed-design/external-tool-connections.md` |
| MODIFIED | Tool実行の関連詳細設計としてDD-05を参照 | `docs/D2/ARCHITECTURE.md` §Tool実行 |
| MODIFIED | 現在の詳細設計文書一覧へDD-05を追加 | `docs/D2/DOCUMENTATION_PLAN.md` |
| ADDED | FR-132, FR-133, AC-41, AC-42: MCP接続とRSS/Atom購読Toolの要件・受け入れ条件 | `docs/D2/REQUIREMENTS.md` |
| MODIFIED | FR-114、NFR-4、NFR-5、NFR-13も含めて契約と検証方針をDD-05へ記述 | `docs/D2/detailed-design/external-tool-connections.md` |

## 影響範囲

検索した語：`MCP`、`alphaXiv`、`Hacker News`、`RSS`、`Atom`、`feed`、`RSS_FEED_URLS`、`ToolRegistry`、`ToolResultPolicy`、`web_list`、`web_page`、`web_archive`、`NFR-13`、`FR-33`、`FR-35`、`FR-37`、`.env.sample`

| 場所 | 内容 | 対応 |
|---|---|---|
| `docs/D2/ARCHITECTURE.md` §Tool実行 | Tool登録・権限・監査の全体設計。MCP/RSSの詳細なし | DD-05への参照を追加する |
| `docs/D2/DOCUMENTATION_PLAN.md` 現在の詳細設計文書 | DD-04まで登録済み | DD-05を追加する |
| `docs/D2/REQUIREMENTS.md` FR-33/34/35/37/114、NFR-4/5/13 | 汎用Tool契約・説明・権限・結果投影・予算・秘密情報 | 既存要件を参照し、FR-132、FR-133、AC-41、AC-42を追加する |
| `docs/D2/TEST_STRATEGY.md` | FR-33等の既存testと実装後のtest方針 | FR-132、FR-133と関連ACのテスト方針を追記する |
| `src/application/tool-registry.ts` | `RegisteredTool`、schema検証、冪等性、resultPolicy | 変更しない。MCP Toolもこの契約へ適合する |
| `src/infrastructure/tools/web-tools.ts` | `web_list`/`web_page`/Web Archive | 変更しない。RSSは検索・本文取得を置き換えず、分担する |
| `src/config/config.ts`、`.env.sample` | 環境変数設定 | 実装Issueで`RSS_FEED_URLS`を追加する。今回は変更しない |
| `config/mcp-servers.yaml` | MCPサーバー設定の正本（新規予定） | 実装Issueで追加する。設計だけ記述する |
| `src/bootstrap/bot-composition.ts` | Tool登録のcomposition | 実装IssueでMCP/RSS Toolを登録する。今回は変更しない |
| `docs/D1/PROJECT_OVERVIEW.md` | Agentの概念・能力 | 変更しない。Tool追加は既存OVの範囲 |
| GitHub MCP Server | 今回の対象から除外 | 設計に含めない |
| Hacker News / はてなブックマーク | RSSの初期購読先 | `RSS_FEED_URLS`の初期値としてDD-05に記載する |
| alphaXiv | 最初のMCP接続先 | DD-05の設定例と許可Toolに記載する |

## 上流への反映

| 文書 | 反映内容 | 状態 |
|---|---|---|
| `docs/D1/PROJECT_OVERVIEW.md` | 新しい価値・能力の変更なし。既存のTool利用・自律探索の範囲 | 不要 |
| `docs/D2/REQUIREMENTS.md` | FR-132、FR-133、AC-41、AC-42を追加し、既存FR-33/34/35/37/114とNFR-4/5/13を参照する | 本Issueで更新 |
| `docs/D2/ARCHITECTURE.md` | Tool実行の詳細設計参照を追加する | 本Issueで更新 |
| `docs/D2/TEST_STRATEGY.md` | FR-132、FR-133とAC-41、AC-42のテスト方針を追加する | 本Issueで更新 |
| `docs/D2/DEBUG_UI.md` | 表示変更なし | 不要 |

## Implementation notes

- 文書IDはDD-05とする。
- MCPはサーバー固有コードを持たず、設定でServerと許可Toolを追加できるClient構造とする。
- 最初のMCP ServerはalphaXivとし、read-onlyの研究Toolだけ許可する。
- RSS/AtomはMCPではなく通常Toolとし、環境設定の許可済み購読先だけを読む。
- 初期購読先はHacker Newsと、はてなブックマークの人気エントリー（総合）とする。
- モデルへTool定義・結果を渡すときは既存のToolRegistry、FR-34、FR-37の契約を通す。
- 秘密情報は環境変数の値として保持し、設計文書・監査・logへ値を書かない。

## Acceptance criteria

- [x] AC-441-1: DD-05がMCP Serverを設定で追加できる汎用Client構造、起動時discoveryと期限、cursor pagination、allowlistと承認descriptor hash（JCS正規化）、決定論的なmodel-facing alias、discoveryの応答・Tool数上限、失敗時の扱いを定めている。
- [x] AC-441-2: DD-05がMCP Toolも既存ToolRegistryのschema検証、権限、予算、timeout、中断、冪等性、FR-114の自然言語結果投影、Experience Integration、監査に従い、standard成功結果とcontent-readをadapterで必ず文字数上限内にし、切り詰めsignalを付けることを定めている。
- [x] AC-441-3: DD-05がMCP prompt/resource、sampling、elicitation、roots、write Toolを初期の対象外とし、ClientCapabilitiesを空objectとし、Serverが広告したtools capabilityだけを確認し、Serverからの要求を拒否する境界を定めている。
- [x] AC-441-4: DD-05がalphaXivを最初のMCP接続先とし、読み取り系Toolだけの初期許可Tool、承認descriptor hash、APIキーの環境変数参照、alphaXiv固有実装を持たないことを定めている。
- [x] AC-441-5: DD-05がRSS/Atomを通常の読み取りToolとし、既存`web_list`/`web_page`/Web Archiveとの役割分担を定めている。
- [x] AC-441-6: DD-05がHacker Newsとはてなブックマークを初期購読先とし、`RSS_FEED_URLS`のlosslessなJSON配列で購読先を追加できること、許可済みHTTPS購読先だけを読み、userinfo・秘密queryを拒否し、public IP検証・redirect・XML entity・応答byte上限を検証し、フィード取得だけを契機に自動入力・自動Event化しないことを定めている。
- [x] AC-441-7: `ARCHITECTURE.md`からDD-05へ参照があり、`DOCUMENTATION_PLAN.md`の詳細設計一覧にDD-05がある。
- [x] AC-441-8: 今回のIssueは文書だけを変更し、実装コード・設定ファイル・`.env.sample`を変更していない。
- [x] AC-441-9: `trace_check`のERRORが0で、FR-132/133未テストのWARNだけが新規要件に由来すること、新しい文脈のレビューと`spec-analyze change`でCRITICAL/HIGHがない。

## Tests

- FR-132、FR-33、FR-35: 実装時にMCP Clientの設定・allowlist・承認descriptor hash・pagination・起動timeout・Tool登録・権限・失敗時のUnit / Contract / Integration testを追加する。
- FR-34、FR-37、FR-114: 実装時にMCPとRSSのTool説明・自然言語結果投影・監査・Experience Integrationの既存共通契約を通ることを確認する。
- FR-133: 実装時にRSS/Atomの解析（RSS 1.0を含む）、環境設定の追加、URL・redirect・XML境界を確認する。
- NFR-5: 実装時にMCP/RSS Toolも既存のRun deadline・call上限・budgetを共有することを確認する。
- NFR-13: 実装時にAPIキーやAuthorization headerがlog、監査、文書へ出ないことを確認する。
- NFR-4: 実装時に許可するTool数・Tool説明・Schemaが登録上限とContext予算を超えないことを確認する。
- AC-41、AC-42: 実装時に各ACを参照するtestを追加する。

### 完了記録

- DD-05を追加し、MCPはServer固有実装を持たない汎用Client、RSS/Atomは通常の読み取りToolとして設計した。
- alphaXivを最初のMCP接続先、Hacker NewsとはてなブックマークをRSSの初期購読先にした。
- レビューとspec-analyzeの指摘を受け、descriptor hash承認、起動・discoveryの期限とpagination、schema変換のfail-closed、content-read/standardの結果上限、HTTPS・redirect・secret redaction、RSS 1.0対応、JSON配列の購読設定、DNS/entity/response-size境界を追加した。
- 要件: FR-132、FR-133、AC-41、AC-42を追加。既存FR-33/34/35/37/114とNFR-4/5/13へ接続した。
- 文書: DD-05、REQUIREMENTS、TEST_STRATEGY、ARCHITECTURE、DOCUMENTATION_PLAN、Issue 441。実装コード・設定ファイル・`.env.sample`は未変更。
- レビュー記録: `docs/work/reviews/2026-12-30-issue-441.md`
- 分析記録: `docs/work/analyze/2026-12-30-441-change.md`
- 検証: 文書変更のみのため実行testなし。`trace_check`はERROR 0 / WARN 2 / INFO 50。WARNは今回追加したFR-132・FR-133の実装testがまだないこと（実装Issueで解消する想定）。`git diff --check`成功。
- 最終レビュー: CRITICAL / HIGH / MEDIUMなし。最終spec-analyze change: CRITICAL 0 / HIGH 0 / MEDIUM 0 / LOW 0。
