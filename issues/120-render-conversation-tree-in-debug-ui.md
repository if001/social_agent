---
created_at: 2026-11-29
status: done
type: change
plan: []
requirements: [NFR-12, AC-27]
requires: agent
---

# 120 Debug UIでConversation Treeを表示する

元計画：ユーザー要求「Conversation Treeで、どのようにGoalが設定され、どのように会話が続いたか確認したい」。

## Background

`conversations`、`conversation_messages`、Event、Run、`conversation_goal_compositions`には、Agent所有ConversationのGoal、外部messageとcorrelationの対応、返信先、各処理の監査情報が保存されている。Debug UIは現在Conversationの一覧だけを表示しており、同一reply chainの開始・継続・Goal・終了を一画面で追えない。

## Dependencies

なし。

## 差分

| 種別 | ID | 内容 | 文書 |
|---|---|---|---|
| MODIFIED | NFR-12 | Conversation messageが返信先external message IDを正本として保存し、Debug UIがreply relationで木として観測表示できることを追加する | `docs/D2/REQUIREMENTS.md` |
| ADDED | AC-27 | Conversation TreeがGoal、mode、lifecycle、返信関係、Event traceへの導線を表示することを確認する | `docs/D2/REQUIREMENTS.md` |

## 影響範囲

検索した語：`conversations`、`conversation_messages`、`conversation_goal_compositions`、`correlationId`、`replyTo`、`Debug UI`。

| 場所 | 内容 | 対応 |
|---|---|---|
| `docs/D2/REQUIREMENTS.md` NFR-12 | Debug UIの観測責務 | 更新する |
| `src/debug-ui/repository.ts` | Conversation / Eventを読取り専用で集める | Conversation Tree用read modelを追加する |
| `src/debug-ui/conversation-view.ts` | Conversation表示の整形 | tree構築・要約関数を追加する |
| `src/debug-ui/page.ts` | Debug UIページ | Conversation一覧にTree表示を追加する |
| `src/infrastructure/persistence/schema.ts` | Conversation正本 | `parent_external_message_id`を追加する |
| `src/infrastructure/ui/discord-adapter.ts` | Discord ingress / delivery | inbound / outboundの返信先message IDを永続化へ渡す |
| `tests/unit/debug-ui.test.ts` | Debug UIの読取り表示 | Treeのroot、reply、Goal、親不明fallbackを検証する |

## 上流への反映

| 文書 | 反映内容 | 状態 |
|---|---|---|
| `docs/D2/REQUIREMENTS.md` NFR-12、AC-27 | Conversation Treeの観測表示 | 反映済み |
| `spec/personal-agent-concept-design-restructured-v2.md` | Agentの認知・保存契約は変えない | 不要 |

## Scope

- `replyTo` を親として辿り、親のない投稿・親が取得範囲外の投稿をrootとして表示する。
- 各ノードに発話者、処理担当Agent、短い本文、時刻、対応Event、Goal / mode / lifecycleを表示する。
- Goal Composerの作成結果をConversation開始ノードへ表示する。
- Event detailを開く既存操作と接続する。
- Debug UIのread-only制約を維持し、Conversation継続の解決ロジックは変更しない。
- `conversation_messages.parent_external_message_id`を返信関係の正本として保存する。inboundはDiscordの`referencedMessageId`、outboundは配送`replyContext.messageId`、通常投稿は`NULL`にする。`parent_known`で新規に保存した通常投稿と既存行を区別し、outboundはsource Run IDも保存して返信ノードから起点Eventを辿れるようにする。

## Out of scope

- 既存DBデータの返信先推測migration。既存rowは親不明rootとして扱う。
- AgentのGoal作成、Lifecycle、reply配送の振る舞い変更。
- Discord上の削除済みmessageの復元。親不明は表示上のrootとして扱う。

## Implementation notes

- 同じ外部messageをAgentごとに観測した記録は、external message IDを表示ノードの同一性に使い、Agentの処理情報は同じノードに併記する。
- 返信先はEvent observationのRuntime監査metadataから読取り、モデル入力・prompt・Memoryへは渡さない。
- Treeは時刻順で安定ソートし、循環又は孤立参照はrootへ退避してUIを壊さない。

## Acceptance criteria

- [x] NFR-12：Debug UIはConversationのmessageをreply relationで木として表示し、root・reply・親不明rootを区別できる。`tests/unit/debug-ui.test.ts`
- [x] NFR-12：各ノードは発話者、処理担当Agent、短い本文、時刻、Event traceへの導線を持つ。`tests/unit/debug-ui.test.ts`、`tests/contract/discord-adapter.contract.test.ts`
- [x] NFR-12：Conversation開始ノードにGoal、mode、ComposerのreasonとLifecycle状態を表示する。`tests/unit/debug-ui.test.ts`
- [x] AC-27：root、複数reply、親不明、AgentごとのGoalを含むunit testがある。`tests/unit/debug-ui.test.ts`
- [x] 差分が正の文書に反映されている。
- [x] 上流への反映がすべて反映済み又は不要である。
- [x] `spec-analyze change` で CRITICAL / HIGH がない。`docs/work/analyze/2026-11-29-change-issue-120.md`

## Tests

- NFR-12：replyToからroot / childを組み立て、親不明をrootとして扱う。
- NFR-12：Conversation Goal、mode、lifecycleとEvent traceリンク用IDをノードへ保つ。
- AC-27：同一外部messageの複数Agent処理を一ノードに集約する。

## 実装メモ

- 返信関係の正本は`conversation_messages.parent_external_message_id`であり、`parent_known`はmigration前の親未記録rowと新規rootを区別する監査用の保存状態である。Drizzle生成migration 0064・0065で追加した。
- 同一外部messageは表示ノードへ集約するが、Agent所有のConversation GoalとEvent/Run traceは各Agent recordのまま併記する。
- 検証：`pnpm run test`、`pnpm run typecheck`、`pnpm run lint`、`pnpm run db:migrate:test`、`pnpm run test:integration -- tests/integration/persistence.test.ts`、`python3 .agents/skills/spec-analyze/scripts/trace_check.py --root .`。
- 独立レビュー：`docs/work/reviews/2026-11-29-issue-120.md`。
