---
created_at: 2026-11-29
status: done
type: change
plan: []
requirements: [FR-94, FR-13]
requires: agent
---

# 121 新規Conversationの返信前にGoal生成を必須にする

## Background

`e5e58422-8400-46d3-a01e-00fc4f7495e6`では、Observation Gateが`engage`後にGoal Composerが失敗したが、Agent Coreが`respond`を返しDiscord配送された。このため物理的なreply chainは進んだ一方で、Conversation Goal・`conversations`・Conversation Lifecycleが存在しなかった。これはFR-94 / C-06の、新規会話は開始AgentのGoalをComposerで形成してから実際の外部発話commitで開始する契約と一致しない。

## Dependencies

なし。

## 差分

| 種別 | ID | 内容 | 文書 |
|---|---|---|
| MODIFIED | FR-94 | 新規ConversationのComposerは1回repairし、なおGoal / modeを作れなければAgent Core・配送を行わず`no-external-action`で完了することを明記する | `docs/D2/REQUIREMENTS.md` |

## 影響範囲

| 場所 | 内容 | 対応 |
|---|---|---|
| Goal Composer runtime / provider | 新規開始に必要なGoal / modeを作成しrepairする | 失敗時の結果を明示する |
| message ingress / runtime | Composer失敗時にAgent Coreを開始しない | no-external-actionでcommitする |
| persistence / outbox | Goalがない新規会話のConversation / Discord配送を作らない | 不変条件をtestする |
| direct reply continuation | 保存済みGoalを復元する既存経路 | Composerを呼ばないことを維持する |
| contract / integration tests | 新規開始、repair成功、repair失敗、既存継続を検証する | 追加する |

## Scope

- 新規のobserved、対応のないhuman / peer direct、自律peer開始では、Goal Composerの`goal`と`mode`が有効な場合だけAgent Coreと外部配送へ進める。
- Composerの構造出力が不正又は失敗した場合、同じ入力とschemaで1回だけrepairする。
- repair後も失敗なら、Agent Coreを呼ばず、`no-external-action`としてEventを完了する。Conversation、Outbox、Conversation Messageを作らない。
- 既存Conversationに対応するdirect replyは保存済みGoal / modeを復元してAgent Coreへ進め、Gate / Composerを迂回する既存契約を維持する。
- Composer失敗を監査可能にするが、モデル生出力や内部思考を保存・表示しない。

## Out of scope

- Conversation Goalの内容・mode分類の変更。
- 既にGoalなしで配送済みの過去reply chainをConversationへ遡及変換するmigration。
- Debug UIのTree表示仕様の変更。

## 上流への反映

| 文書 | 反映内容 | 状態 |
|---|---|---|
| `docs/D2/REQUIREMENTS.md` FR-94 | 新規会話のGoal必須・repair失敗時no-external-action | 反映済み |
| `docs/D2/TEST_STRATEGY.md` | FR-94の開始・継続・失敗の検証を明記 | 反映済み |
| `spec/personal-agent-concept-design-restructured-v2.md` C-06 | 既存の「Composerで作る」契約の実装詳細化であり変更不要 | 不要 |

## Acceptance criteria

- [x] FR-94：新規Conversationは有効なGoal / modeなしにAgent Core又はDiscord配送へ進まない。
- [x] FR-13：Composerの構造出力失敗は1回repairし、repair成功時だけ新規Conversationを開始する。
- [x] FR-94：repair後も失敗すると`no-external-action`で完了し、Conversation、Outbox、Conversation Messageを残さない。
- [x] FR-94：既存Conversationへのdirect replyはComposerを呼ばず、保存済みGoal / modeでAgent Coreへ進む。
- [x] unit / contract / integration testで上記を確認する。

## Tests

- Goal Composerの初回不正出力をrepairし、有効なGoal / modeで開始する。
- Goal Composerがrepair後も失敗する場合、Agent Core / outbox / Conversation writeを行わない。
- 既存Conversation continuationがComposer呼出しを行わない。

## 実装メモ

- observed peer投稿はObservation Gateが未設定ならfail-closedでignore監査だけを記録する。Gate / Composerを迂回してAgent Coreへ入る経路は持たない。
- Goal Composerは初回失敗時に同じ入力で1回だけrepairし、repair成功時だけcandidate ConversationとしてAgent Coreと配送へ進める。
- `tests/system/observation-gate.test.ts`でGate未設定、repair成功、repair失敗、既存Conversation継続を確認した。`pnpm run typecheck`、`pnpm run lint`、`pnpm run test`（357件）、`pnpm run test:system`（74件）、`pnpm run test:integration`（80件）が成功した。
- 独立レビュー記録: `docs/work/reviews/2026-11-29-issue-121.md`。初回レビューの3件は修正済みで、再レビューで要件上の残件なし。
