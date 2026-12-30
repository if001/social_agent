---
created_at: 2026-12-30
status: done
type: change
plan: []
requirements: [FR-132, AC-41]
requires: agent
---

# 444 alphaXiv実接続のdescriptor承認とformat対応

## Background

Issue 443 の実装後、ユーザー提供の `ALPHAXIV_API_KEY` で alphaXiv Streamable HTTP MCP Server へ実接続して動作確認した。initialize と `tools/list` は成功し、45 Tool が返った。設定済みの読み取り3 Tool は実在したが、次の2点でまだ登録されない。

- `config/mcp-servers.yaml` の `approvedDescriptorSha256` は未承認placeholderのままである。
- `discover_papers` と `get_paper_content` の入力Schemaが `format`（`date` / `uri`）を使うが、実装の対応keyword一覧に `format` がなくfail-closedで拒否される。

実接続で得た説明とhashは次のとおり（descriptionは読み取り用途のみ）。

| Tool | 実descriptor SHA-256 | 実際の主な入力 |
|---|---|---|
| discover_papers | `99cf0a219a866b2c3a0b020212b4bf330a4d84f55e4d7db66aea03a8c0204874` | keywords (string[]), question, difficulty |
| lookup_paper | `9367f8b90589a234feae898a88b68ab716cee3fc6b4a0c7e0154f0ced6627137` | query |
| get_paper_content | `01a5dc0783081803ea3a2c5af925ad08ad5cedd308eabf88e13991f96d1d962b` | url (uri), fullText? |

## 差分

| 種別 | ID | 内容 | 文書 |
|---|---|---|---|
| MODIFIED | FR-132 | MCP入力JSON Schemaの対応範囲に`format`（date / uri）を追加する | `docs/D2/detailed-design/external-tool-connections.md` |
| MODIFIED | FR-132 | 実alphaXiv descriptorの承認hashを3 Toolへ設定する | `config/mcp-servers.yaml` |

## 影響範囲

検索した語：`format`、`approvedDescriptorSha256`、`jsonSchemaToZod`、`FR-132`

| 場所 | 内容 | 対応 |
|---|---|---|
| `docs/D2/detailed-design/external-tool-connections.md` §2.2 | 対応JSON Schema keyword一覧 | `format`（date / uri）を追記 |
| `src/infrastructure/tools/mcp-tools.ts` | schema whitelistとformat検査 | `format: date/uri`を対応、他のformatはfail-closed |
| `config/mcp-servers.yaml` | alphaXivの3承認hash | 実descriptorのhashへ更新 |
| `tests/unit/mcp-tools.test.ts` | schema変換test・config test | date/uriの受理/拒否、3hashを追加 |
| `docs/D2/TEST_STRATEGY.md` | FR-132のテスト分類 | 既存のUnit/Contract/etc.対応のままで追加不要 |
| `docs/D2/REQUIREMENTS.md` / `docs/D2/ARCHITECTURE.md` | FR-132・構成 | 要件・構成の変更なし |

## 上流への反映

| 文書 | 反映内容 | 状態 |
|---|---|---|
| `docs/D1/PROJECT_OVERVIEW.md` | 変更なし | 不要 |
| `docs/D2/REQUIREMENTS.md` | FR-132の範囲内。要件変更なし | 不要 |
| `docs/D2/ARCHITECTURE.md` | 構成変更なし | 不要 |
| `docs/D2/TEST_STRATEGY.md` | 既存FR-132のテストでカバー。変更不要 | 不要 |
| `docs/D2/detailed-design/external-tool-connections.md` | 対応Schema keywordへ`format`を追記 | 反映済み |

## Dependencies

- Issue 443（done）

## Scope

- JSON Schema converterで `format`（少なくとも `date` / `uri`）を、対応する検証制約として保持する。
- DD-05の対応JSON Schema keyword一覧に `format` を追加する。
- 実接続で確認した上表のhashを `config/mcp-servers.yaml` の3つの `approvedDescriptorSha256` へ設定する。
- 実サーバーへの読み取り専用Tool呼び出しで、3 Toolが登録・実行できることを確認する。

## Out of scope

- alphaXivのwrite Tool、研究者/コミュニティ/ LibraryのTool、それらのallowlist追加
- alphaXiv固有の実行経路やnew Tool要求
- API keyの保存・文書化
- MCP/RSSの設計変更（SCHEMA `format`対応と、実データの承認hash設定を除く）

## Implementation notes

- `format` は Zod の `z.fromJSONSchema` が `date` / `uri` を検証すること、および現行alphaXivの3 Toolが使う値がこの2つであることを確認している。未対応formatはfail-closedとする。
- descriptor approvalは実接続で取得したname / description / inputSchema全体のJCS+NFC SHA-256。descriptionとschemaの変更でhashが変わるため、変更時の再承認が必要。

## Acceptance criteria

- [x] AC-444-1: `format: date` / `format: uri` を使うJSON SchemaをlosslessにZodへ変換し、不正なdate/uriを拒否する。未対応formatは登録しない。
- [x] AC-444-2: DD-05の対応JSON Schema keyword一覧が実装と一致する。
- [x] AC-444-3: `config/mcp-servers.yaml` の3つのapprovedDescriptorSha256が実サーバーのdescriptorと一致し、3 Toolが `createMcpTools` で登録される。
- [x] AC-444-4: 実alphaXivの読み取り専用呼び出し（discover_papers / lookup_paper / get_paper_content）が成功し、write Toolは登録されない。
- [x] AC-444-5: Unit testが追加され、`tsc --noEmit`、`trace_check`、`git diff --check`が成功する。

## Tests

- FR-132, AC-41: JSON Schemaのformat date/uri変換と検証、未対応formatの拒否をUnit testで確認する。
- FR-132, AC-41: 実接続で3つのdescriptor hashと登録Tool集合を確認する（鍵は文書・logへ出力しない）。
- FR-132: 実接続で3つの読み取りToolを1回ずつ呼び、応答のmodel viewが生成されることを確認する。

## 完了記録

- 実接続（2026-12-30、`ALPHAXIV_API_KEY` はlocal env fileから読み込み、値は表示・記録していない）: initialize成功、`tools/list`は45 Tool。承認3 ToolのhashはIssue記載の実hashと一致した。
- `config/mcp-servers.yaml`を反映後、`createMcpTools`は3 Toolだけを登録した。aliasは `mcp_alphaxiv_discover_papers_4fa82b671f` / `mcp_alphaxiv_lookup_paper_f07235db3d` / `mcp_alphaxiv_get_paper_content_3b5c9dd4bb`。write Toolは登録されなかった。
- 実呼び出し: `lookup_paper`（query="Attention Is All You Need"）成功、model 1282文字。`get_paper_content`（https://arxiv.org/abs/1706.03762）成功、raw 25092文字、model 2000文字で切り詰めsignalあり。`discover_papers`（mixture of experts、question、difficulty=3）成功、model 2000文字で切り詰めsignalあり。
- `format`はZod `fromJSONSchema`でdate/uri検証できることを確認し、未対応formatは登録しない。Unit suiteは561 test中558 passed / 3 failed（既存のagent-core-procedure 3件、main由来）。`tsc --noEmit`成功、`trace_check` ERROR 0 / WARN 0 / INFO 48、`git diff --check`成功。
- 実検証の詳細: `docs/work/test-runs/2026-12-30-issue-444.md`。
