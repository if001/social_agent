---
created_at: 2026-11-20
status: done
type: change
plan: []
requirements: [FR-77, NFR-8]
ui: []
requires: agent
---

# 059 Model Toolから永続Record IDを除去する

起点：#055 のFR-77実装確認

## Background

peer actorのcanonical subject解決はRuntimeへ閉じたが、既存の`concern_list`、`concern_get`、`concern_history`、`event_search`、`event_tool_results_get`などはLLMに永続Record IDを返し、後続Tool入力にも受け取る。FR-77の「LLMはIDを扱わない」に反するため、Toolを自然言語の候補・Runtime発行の局所参照・固定範囲のいずれかへ置換する必要がある。

## Dependencies

- 055

## Scope

- 現行FR-77に照らし、Model Toolのschema・Tool結果・repair payloadに残る永続Record IDを監査する。
- Runtimeが後続Toolのために発行した参照（Scheduled TaskのtaskId、Web ArchiveのsnapshotIdなど）はFR-77の例外として維持する。
- どのToolも発行していないEvent IDを入力に要求する`event_tool_results_get`を削除する。
- 永続IDを再導入すると失敗するTool契約testを追加する。

## Out of scope

- Runtime発行参照をrun-scopedな短命handleへ置き換えること。
- Debug UIと監査Recordの永続ID表示。

## Acceptance criteria

- [x] AC-059-1：Model Toolのschema・Tool結果・repair入力に、Runtime発行参照以外の永続Record ID又はtransport identityが含まれない。
- [x] AC-059-2：Runtime発行参照は後続Toolの対象指定に必要なものだけに限定され、Tool契約testで許可リストが守られる。
- [x] AC-059-3：`event_tool_results_get`が削除され、Event IDをモデル入力に要求するToolが存在しない。
- [x] AC-059-4：永続IDを再導入すると失敗するTool契約testがある。

## Tests

- FR-77：全Tool definition、Tool result projection、repair payloadを横断するcontract testを追加する。
- NFR-8：局所参照のcross-run / cross-agent / expiry拒否をunit testする。

## 差分

| 種別 | ID | 内容 | 文書 |
|---|---|---|---|
| MODIFIED | FR-77 | 永続ID非露出を全LLM Toolに適用する | `docs/D2/REQUIREMENTS.md` |

## 影響範囲

| 場所 | 内容 | 対応 |
|---|---|---|
| `src/infrastructure/tools/agent-context-tools.ts` | Concern / Event / Memory ToolのID露出 | 更新する |
| `src/application/tool-registry.ts` | Tool結果投影と局所参照の境界 | 更新する |
| `src/infrastructure/agent/*` | Core / G3 / Reflectionへのschema・repair payload | 更新する |
| `src/debug-ui/` | 監査IDの表示 | 更新しない（model-facingではない） |
| `tests/contract/`、`tests/unit/` | ID-freeと局所参照の境界 | 更新する |

## 上流への反映

| 文書 | 反映内容 | 状態 |
|---|---|---|
| `spec/` | OV-09に従う。一次仕様変更不要 | 不要 |
| `docs/D2/REQUIREMENTS.md` | FR-77の既存文言で要求済み | 反映済み |
| `docs/D2/ARCHITECTURE.md` | ADR-20の既存文言で設計済み | 反映済み |


## 実装メモ

- 現行FR-77の「後続Toolに必要なRuntime発行参照は例外」に合わせた。
- `event_tool_results_get`はモデル入力にEvent IDを要求し、そのIDを発行するToolが現行経路にないため削除した。
- Scheduled TaskのtaskIdとWeb ArchiveのsnapshotIdはRuntime発行参照として維持する。


## 上流への反映

| 文書 | 反映内容 | 状態 |
|---|---|---|
| `spec/` | FR-77の既存のRuntime発行参照例外に合わせ、一次仕様変更なし | 不要 |
| `docs/D2/TEST_STRATEGY.md` | FR-77の検証対象に`tests/unit/model-tool-references.test.ts`を追加 | 反映済み |
| `docs/D2/ARCHITECTURE.md` | 既存のADR-20（Runtime発行参照の限定公開）で整合 | 不要 |

## レビュー

初回レビューで修復用`toolEvidence`がTool modelViewを通らず永続IDを露出する問題を指摘され、Registered ToolRegistryを使うprojectionへ修正した。
再レビューで失敗時に成功用modelViewが適用される回帰を指摘され、失敗時はID除去だけを行う失敗viewへ修正した。
最終レビューで残件なし。
