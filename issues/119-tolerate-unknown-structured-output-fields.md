---
created_at: 2026-11-29
status: done
type: change
plan: []
requirements: [FR-13, FR-65, NFR-23, AC-26]
requires: agent
---

# 119 未知の構造化出力 field を破棄する

元計画：2026-11-28 の Experience Integration `event-experience` が、正しい `summary` / `facts` に余分な `memories` を含めただけで失敗した事象。

## Background

LLM は対象外の field を混入し得る。余分な field だけで Event Experience やその他の構造化出力を失敗にすると、既知 field が正しい場合にも後続処理が失われる。一方、必須 field の欠落や既知 field の不正を黙って補完してはならない。

## Dependencies

なし。

## 差分

| 種別 | ID | 内容 | 文書 |
|---|---|---|---|
| MODIFIED | FR-13 | 未知 field を用途別の許可 field へ射影して破棄する | docs/D2/REQUIREMENTS.md |
| MODIFIED | FR-65 | 共通出力正規化を構造化出力の境界に適用する | docs/D2/REQUIREMENTS.md |
| MODIFIED | NFR-23 | JSON parser 後、未知 field を破棄してから検証する | docs/D2/REQUIREMENTS.md |
| ADDED | AC-26 | unknown field の破棄と既知 field 不正の保持を Contract test で検証する | docs/D2/REQUIREMENTS.md |

## 影響範囲

検索した語：`parseModelJson`、`safeParse`、`toolStrategy`、`modelJsonSchema`、`strict()`。

| 場所 | 内容 | 対応 |
|---|---|---|
| `src/infrastructure/agent/model-json-parser.ts` | 通常OllamaのJSON parser | 用途別schemaへ射影する共通APIを追加する |
| `src/infrastructure/agent/*-model.ts`、`*-harness.ts` | 通常Ollama構造化出力の各呼出し | 共通APIを利用する |
| `src/infrastructure/agent/deep-agent-harness.ts`、`reflection-harness.ts`、`g3-harness.ts` | toolStrategyの構造化出力 | 同じ正規化を最終schema検証前に適用する |
| `tests/contract`、`tests/unit` | 出力契約 | unknown field は採用、既知field不正は不採用を検証する |
| `spec/personal-agent-concept-design-restructured-v2.md` | 個体コンセプト | 不要。JSON境界の実装契約であり、概念を変更しない |

## 上流への反映

| 文書 | 反映内容 | 状態 |
|---|---|---|
| `docs/D2/REQUIREMENTS.md` | FR-13、FR-65、NFR-23、AC-26 | 反映済み |
| `spec/personal-agent-concept-design-restructured-v2.md` | 概念変更なし | 不要 |

## Scope

- JSONとして構文解析できた object / array から、対象schemaが許可する既知 field だけを再帰的に残す共通正規化を追加する。
- 通常Ollama、DeepAgent、Reflection、G3、Gate、Composer、Concern関連モデル、評価器を含む構造化LLM**最終出力**の検証前に適用する。
- 未知fieldのパス・件数だけを監査可能にし、本文値をログへ出さない。
- 正しい既知fieldに未知fieldだけが混ざる出力はrepairなしで採用する。

## Out of scope

- JSONでない形式の復元、既知fieldの値補完、旧schemaとの恒久互換。
- Tool入力・外部API応答の契約緩和。Tool引数は副作用・権限境界のため従来どおりstrict validationを維持する。

## Implementation notes

- Zodのobject shape、array item、union / discriminated union、optional / nullable / wrapper schemaを扱う共有projectionにする。
- projection不能なschemaは既存の厳格検証に委ね、知らない値を採用しない。
- 既知fieldの欠落、型・enum・長さ・件数・相互制約の不正は従来のrepair / failure経路を維持する。

## Acceptance criteria

- [x] FR-13：未知fieldだけを含む構造化LLM出力は、許可fieldを保持してcommit可能である。
- [x] FR-65：通常OllamaとDeepAgentの双方が同じ出力正規化を通る。
- [x] NFR-23：JSON以外は受理せず、既知fieldの不正はrepair又は失敗のままである。
- [x] AC-26：共通projectionのContract testと、Experience Integrationの`memories`混入回帰testがある。
- [x] 差分が正の文書に反映されている。
- [x] 上流への反映がすべて反映済み又は不要である。
- [x] `spec-analyze change` で CRITICAL / HIGH がない。

## Tests

- FR-13：未知 root / nested field の削除、既知field欠落・型違いの非補完。
- FR-65：通常OllamaおよびDeepAgent / toolStrategy最終出力への共通projection適用。
- NFR-23：YAML・自由文・壊れたJSONの拒否を維持。
- AC-26：`event-experience` の `memories` 混入が `summary` / `facts` の成功を妨げない。

## Implementation result

- `modelOutputJsonSchema()` は最終出力に限って provider の未知field拒否を緩め、Runtimeの共通projectionが未知fieldを破棄する。`modelJsonSchema()` はTool引数用のstrict schemaのままにした。
- DeepAgent、Reflection、G3、Prediction、通常Ollama各モデル、評価器が共通projectionを通る。破棄時はfield pathと件数だけをログに残す。
- `pnpm typecheck`、`pnpm lint`、`pnpm test`、`trace_check.py --root .`（ERROR 0）を確認した。
