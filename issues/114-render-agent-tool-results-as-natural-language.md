---
created_at: 2026-11-27
status: done
type: change
plan: []
requirements: [C-16, C-21, C-22, FR-36, FR-77, FR-80, FR-85, NFR-20]
ui: []
requires: agent
---

# 114 Agent向けTool Resultを自然言語viewへ統一する

起点：2026-11-27 の会話。「Toolの入力は厳格な構造、Tool ResultはAgentの認知に適した自然言語」とする決定。

## Background

Concern、Feeling、Moodを正規化した現在、Agent向けTool Resultには内部のJSON object、enum code、DB field名がそのまま返る経路が残る。これは永続状態・Runtime処理には適するが、Agentが現在の関心、動機、感情、記憶を意味として理解するための表現ではない。

構造化出力の厳格さと、入力の可読な自然言語viewは別の責務である。canonical stateは構造のまま保持し、Runtimeが決定論的に自然言語viewを生成してTool Resultへ返す。enum表示名の未定義・変換失敗は失敗にせず、元のenum codeと強度を表示する。

## Dependencies

- #113 done

## 差分

| 種別 | ID | 内容 | 文書 |
|---|---|---|---|
| MODIFIED | C-16 | Tool ResultはAgent向けに自然言語viewを返し、Tool入力・Runtime内部の構造と分離する | `spec/personal-agent-concept-design-restructured-v2.md` |
| MODIFIED | C-21 | Tool結果の構造と表示viewの境界、enum表示フォールバックを実装設計に定める | `spec/personal-agent-implementation-design-v2.md` |
| MODIFIED | FR-77 | Agentが後続Toolで対象を指定するために必要な安定参照だけを例外として公開できるよう、ID全面禁止の旧記述を置換する | `docs/D2/REQUIREMENTS.md` |
| ADDED | FR-114 | Agent向けTool Resultの自然言語view、参照値例外、enum変換フォールバックを定義する | `docs/D2/REQUIREMENTS.md` |

## Scope

- 一次仕様、Requirements、Architectureに、Tool入力・内部値・構造化出力とAgent向けTool Result viewの責務分離を記載する。
- Tool Resultのうち、後続Toolの対象特定、ページング、ファイル操作などに必要な安定参照を除き、Agentが読む意味内容を自然言語へ整形する。
- Concern (`focus` / `motiveKinds`)、Feeling、Moodをまず対象にする。Memory、Relationship、検索結果など既に本文要約を返すToolも同じ原則に揃える。
- enum codeから日本語表示への変換を一か所のDomain metadataへ集約する。対応がないcodeや例外では元の値を可読な形で出力し、Toolを失敗させない。
- Skill / promptには個別fieldやenum表を重複記載せず、Tool Resultを判断材料として読む行動規則だけを残す。
- Tool Resultの自然言語viewと、構造化Agent Core出力契約を別々に検証するテストを追加する。

## Out of scope

- LLMの構造化最終出力を自然言語出力へ変更すること。
- DBのcanonical enum、Concern / Feeling / Moodの永続形式を変更すること。
- Agentが必要な対象を選ぶための検索・ページング・Runtime束縛そのものを削除すること。

## Implementation notes

- viewは保存しない派生値とし、Runtimeがcanonical値から決定論的に生成する。LLMにviewを再要約・再保存させない。
- 安定参照は、後続Toolの入力に必要な場合だけ返す。例：ページcursor、選択済みの対象handle、ファイル名・path。表示の便宜だけでcanonical DB IDを返さない。
- Tool resultをJSON transportで返す必要がある場合も、Agentが読む本文は`text`等の自然言語viewにし、構造はRuntimeだけが消費する最小の参照値に限る。
- enum metadataはschema、renderer、descriptionの共通正本とし、Skillやsystem promptへ手書きで複写しない。

## Acceptance criteria

- [x] AC-114-1：一次仕様とRequirementsが、構造化出力と自然言語Tool Result viewを明確に区別する。
- [x] AC-114-2：Concern、Feeling、Moodを返すAgent向けTool Resultが、Agentに読める自然言語viewを返す。
- [x] AC-114-3：安定参照がない読み取りToolはcanonical IDやfield名だけの構造をAgentへ返さない。後続操作に必要な参照だけは明示的に許可される。
- [x] AC-114-4：enum表示名が未定義でも、元enum codeと値を用いたviewが返り、Tool呼び出しは成功する。
- [x] AC-114-5：Skill / system promptにenum意味の重複した手書き定義がない。
- [x] AC-114-6：`spec-analyze change`で本Issueに関するCRITICAL / HIGH指摘がない。

## Tests

- C-16, C-21, FR-114：Concern、Feeling、Moodのcanonical値から自然言語viewを決定論的に生成する。
- FR-114：未知enum又は表示metadata欠落で元codeを表示して成功する。
- FR-77：後続操作を必要としないTool Resultはcanonical IDをAgent向けviewへ含めず、必要なToolだけが参照値を返す。
- FR-65, NFR-20：Agent Coreの構造化出力schemaは引き続きenumとdescriptionを保持し、Tool Result viewへ依存しない。

## 上流への反映

| 文書 | 反映内容 | 状態 |
|---|---|---|
| `spec/personal-agent-concept-design-restructured-v2.md` | Tool Resultの自然言語viewと構造化出力の分離 | 承認済み |
| `spec/personal-agent-implementation-design-v2.md` | Tool view rendererと最小参照値の詳細 | 承認済み |
| `docs/D2/REQUIREMENTS.md` | FR-77修正、FR-114追加 | 承認済み |
| `docs/D2/ARCHITECTURE.md` | Adapter / renderer責務の記載 | 承認済み |

## 完了記録

- `pnpm test`（330 tests）、system Tool loop / self-drive、`pnpm run typecheck`、`pnpm run lint` を通過。
- `trace_check.py --root .` は ERROR 0件。本Issue起因のWARNは0件。
- 独立レビューの指摘は[`docs/work/reviews/2026-11-27-issue-114.md`](../docs/work/reviews/2026-11-27-issue-114.md)で対応済み。
