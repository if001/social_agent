# Documentation Plan

## 文書の役割

- `docs/D1/PROJECT_OVERVIEW.md`：プロジェクトの概念と方針を示す一次ドキュメント。
- `docs/D2/REQUIREMENTS.md`：利用者とAgentから観測できる振る舞い、制約、受け入れ条件を示す。
- `docs/D2/ARCHITECTURE.md`：システム全体の構成と技術判断を示す。
- `docs/D2/design/`：領域ごとの設計を示す。責務、データの流れ、状態、境界、採用した判断を書く。
- `docs/D2/detailed-design/`：領域ごとの詳細設計を示す。データ構造、モジュール契約、処理順序、失敗時の処理、移行を書く。
- `docs/D2/TEST_STRATEGY.md`：要件とテストの対応、テストの範囲を示す。
- `docs/D2/DEBUG_UI.md`：Debug UIの設計を示す。
- `docs/work/`：作業中の記録を示す。実装とテストの根拠にしない。

## 領域

設計と詳細設計は、画面やIssueではなく、安定した領域ごとに分ける。

- `conversation`
- `person-knowledge`
- `emotion-motivation`
- `context-attention`
- `memory-reflection-prediction`
- `runtime-persistence`
- `debug-ui`

領域内に複数の独立した設計がある場合だけ、その領域の下にファイルを分ける。

## 現在の設計文書

| 文書 | ID | 内容 |
|---|---|---|
| `docs/D2/design/system-implementation.md` | D-01〜D-10, D-59 | Agentの実装構造 |
| `docs/D2/design/prediction.md` | D-11〜D-52 | 予測、予測誤差、背景経験 |
| `docs/D2/design/agent-layers.md` | D-53 | Agentのレイヤー構造と接続 |
| `docs/D2/design/conversation.md` | D-54 | ConversationとConcernの層、継続 |
| `docs/D2/design/person-knowledge.md` | D-55 | RelationshipとPersonBasicKnowledge |
| `docs/D2/design/emotion-motivation/emotion.md` | D-56 | 感情の概念と変化 |
| `docs/D2/design/emotion-motivation/motivation.md` | D-57, D-60 | 動機、社会性、substrate、受け身だけによるanger生成の禁止 |
| `docs/D2/design/emotion-motivation/autonomy-cycle.md` | D-58 | 不完全さ、自律、感情の循環 |

## 現在の詳細設計文書

| 文書 | ID | 内容 |
|---|---|---|
| `docs/D2/detailed-design/conversation-message-model.md` | DD-01 | Conversation Message、保存構造、Tree、counter |
| `docs/D2/detailed-design/person-knowing.md` | DD-02 | 相手を知る段階、flow、情報不足の計算 |
| `docs/D2/detailed-design/context-coordination.md` | DD-03 | Contextの時間軸、ToolとActionへの接続 |
| `docs/D2/detailed-design/concern-creation.md` | DD-04 | Concern作成のContext、policy選択、focus生成、profile、探索候補、記事seed、保存 |
| `docs/D2/detailed-design/external-tool-connections.md` | DD-05 | MCPの汎用接続とRSS/Atom読み取りTool、既存Tool Registryとの境界 |

## ID

| 種類 | 定義する場所 | ID |
|---|---|---|
| プロジェクト概要 | `docs/D1/PROJECT_OVERVIEW.md` | `OV-NN` |
| 機能要件 | `docs/D2/REQUIREMENTS.md` | `FR-N` |
| 非機能要件 | `docs/D2/REQUIREMENTS.md` | `NFR-N` |
| 受け入れ条件 | `docs/D2/REQUIREMENTS.md` | `AC-N` |
| 設計 | `docs/D2/design/*.md` | `D-NN` |
| 詳細設計 | `docs/D2/detailed-design/*.md` | `DD-NN` |
| UIの規則 | `docs/D2/UI_GUIDELINES.md` | `UI-N` |
| 技術判断 | `docs/D2/ARCHITECTURE.md`、`docs/D2/adr/*.md` | `ADR-N` |
| 実装作業 | `docs/D2/IMPLEMENTATION_PLAN.md` | `W-N` |

設計と詳細設計は、要件、別の設計、又は一次ドキュメントのIDを参照してよい。要件も、設計上の制約を受ける場合は設計IDを参照してよい。参照先の文書が現在の内容を説明していることを確認する。

## C-IDからの移行

Issue 411で、既存のC-IDを次の一覧に示すIDへ移した。C-IDは再利用しない。

C-73の記述は移行時点の内容を保持している。現在の要件との整合は後続Issueで扱う。

## 文書の移動

Issue 411で、次の文書を移した。

| 旧位置 | 新位置 |
|---|---|
| `docs/D1/personal-agent-concept-design-restructured-v2.md` | `docs/D1/PROJECT_OVERVIEW.md` |
| `docs/D1/personal-agent-implementation-design-v2.md` | `docs/D2/design/system-implementation.md` |
| `docs/D1/prediction-error-design.md` | `docs/D2/design/prediction.md` |

`docs/work/notes/prediction_error.md`は古い記述であり、現行文書から参照しない。

## Issue 412で移動した設計メモ

| 旧位置 | 新位置 |
|---|---|
| `docs/work/notes/2026-12-11-layer-structure.md` | `docs/D2/design/agent-layers.md` |
| `docs/work/notes/2026-12-12-conversation-concern-layers.md` | `docs/D2/design/conversation.md` |
| `docs/work/notes/2026-12-13-person-knowledge-model.md` | `docs/D2/design/person-knowledge.md` |
| `docs/work/notes/2026-12-19-emotion-concept.md` | `docs/D2/design/emotion-motivation/emotion.md` |
| `docs/work/notes/2026-12-19-motivation-emotion-sociality-model.md` | `docs/D2/design/emotion-motivation/motivation.md` |
| `docs/work/notes/2026-12-21-incompleteness-autonomy-emotion-cycle.md` | `docs/D2/design/emotion-motivation/autonomy-cycle.md` |
| `docs/work/notes/2026-12-22-conversation-message-model-simplification.md` | `docs/D2/detailed-design/conversation-message-model.md` |
| `docs/work/notes/2026-12-14-knowing-stage-layers.md` | `docs/D2/detailed-design/person-knowing.md` |
| `docs/work/notes/2026-12-16-person-knowing-flow.md` | `docs/D2/detailed-design/person-knowing.md` |
| `docs/work/notes/agent-context-coordination.md` | `docs/D2/detailed-design/context-coordination.md` |
| `docs/work/notes/2026-12-19-emotion-concept-implementation-review.md` | `docs/work/reviews/2026-12-19-emotion-concept-implementation-review.md` |

## 廃止したC-ID

- C-01（廃止）：OV-01へ移行
- C-02（廃止）：OV-02へ移行
- C-03（廃止）：OV-03へ移行
- C-04（廃止）：OV-04へ移行
- C-05（廃止）：OV-05へ移行
- C-06（廃止）：OV-06へ移行
- C-07（廃止）：OV-07へ移行
- C-08（廃止）：OV-08へ移行
- C-09（廃止）：OV-09へ移行
- C-10（廃止）：OV-10へ移行
- C-11（廃止）：OV-11へ移行
- C-12（廃止）：OV-12へ移行
- C-13（廃止）：OV-13へ移行
- C-14（廃止）：OV-14へ移行
- C-15（廃止）：OV-15へ移行
- C-16（廃止）：OV-16へ移行
- C-17（廃止）：OV-17へ移行
- C-18（廃止）：OV-18へ移行
- C-19（廃止）：OV-19へ移行
- C-72（廃止）：OV-20へ移行
- C-73（廃止）：OV-21へ移行
- C-20（廃止）：D-01へ移行
- C-21（廃止）：D-02へ移行
- C-22（廃止）：D-03へ移行
- C-23（廃止）：D-04へ移行
- C-24（廃止）：D-05へ移行
- C-25（廃止）：D-06へ移行
- C-26（廃止）：D-07へ移行
- C-27（廃止）：D-08へ移行
- C-28（廃止）：D-09へ移行
- C-29（廃止）：D-10へ移行
- C-30（廃止）：D-11へ移行
- C-31（廃止）：D-12へ移行
- C-32（廃止）：D-13へ移行
- C-33（廃止）：D-14へ移行
- C-34（廃止）：D-15へ移行
- C-35（廃止）：D-16へ移行
- C-36（廃止）：D-17へ移行
- C-37（廃止）：D-18へ移行
- C-38（廃止）：D-19へ移行
- C-39（廃止）：D-20へ移行
- C-40（廃止）：D-21へ移行
- C-41（廃止）：D-22へ移行
- C-42（廃止）：D-23へ移行
- C-43（廃止）：D-24へ移行
- C-44（廃止）：D-25へ移行
- C-45（廃止）：D-26へ移行
- C-46（廃止）：D-27へ移行
- C-47（廃止）：D-28へ移行
- C-48（廃止）：D-29へ移行
- C-49（廃止）：D-30へ移行
- C-50（廃止）：D-31へ移行
- C-51（廃止）：D-32へ移行
- C-52（廃止）：D-33へ移行
- C-53（廃止）：D-34へ移行
- C-54（廃止）：D-35へ移行
- C-55（廃止）：D-36へ移行
- C-56（廃止）：D-37へ移行
- C-57（廃止）：D-38へ移行
- C-58（廃止）：D-39へ移行
- C-59（廃止）：D-40へ移行
- C-60（廃止）：D-41へ移行
- C-61（廃止）：D-42へ移行
- C-62（廃止）：D-43へ移行
- C-63（廃止）：D-44へ移行
- C-64（廃止）：D-45へ移行
- C-65（廃止）：D-46へ移行
- C-66（廃止）：D-47へ移行
- C-67（廃止）：D-48へ移行
- C-68（廃止）：D-49へ移行
- C-69（廃止）：D-50へ移行
- C-70（廃止）：D-51へ移行
- C-71（廃止）：D-52へ移行
