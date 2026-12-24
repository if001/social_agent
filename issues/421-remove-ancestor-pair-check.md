---
created_at: 2026-12-24
status: done
type: change
plan: []
requirements: [FR-125, AC-33]
requires: agent
---

# 421 Conversation分岐の祖先pair探索を削除する

## Background

Issue 420では、「同じpairのConversationは、messageを共有する同じAgentの分岐系統に1つだけ」とし、`conversationBranchContainsPair`で共有messageをたどって祖先や兄弟のpairを確認していた。

ユーザーは2026-12-24に、次のように決めた。

- 「同じpairのConversationは分岐しない」ルールは保つ
- 祖先までたどって同じpairを禁止しない
- Conversationはrootから続く連鎖だが、親Conversationを見る必要はない
- `botA-botB → user-botB → botA-botB` のように、別のpairを経由して祖先と同じpairへ再到着するConversationはあり得る

通常の分岐規則では、新しいpairは最後のmessageの送信者sと真の第三者tの`{s,t}`である。tは分岐元pairの参与者ではないため、`{s,t}`が分岐元pairと一致することはない。直接同じpairへの分岐禁止は明記したまま、祖先を含むグループ単位の重複判定だけを削除する。

## Dependencies

- Issue 420（done）

## 差分

| 種別 | ID | 内容 | 文書 |
|---|---|---|---|
| MODIFIED | FR-125 | 分岐系統全体のsame-pair禁止を削除し、直接同じpairへの分岐禁止だけを残す | docs/D2/REQUIREMENTS.md |
| MODIFIED | AC-33 | 祖先pairを対象にしない分岐確認へ更新する | docs/D2/REQUIREMENTS.md |
| MODIFIED | ADR-26 | 分岐系統のsame-pair一意性を削除する | docs/D2/ARCHITECTURE.md |
| MODIFIED | DD-01 | 分岐系統の定義、祖先探索、same-pair再入禁止を削除し、CT-11hを許容ケースへ戻す | docs/D2/detailed-design/conversation-message-model.md |

## 影響範囲

検索した語：分岐系統、`conversationBranchContainsPair`、`pairAlreadyInBranch`、祖先、同じpair、CT-11h、mirror。

| 場所 | 内容 | 対応 |
|---|---|---|
| docs/D2/REQUIREMENTS.md | FR-125、AC-33のsame-pair・分岐系統部分 | 更新する |
| docs/D2/ARCHITECTURE.md | ADR-26のsame-pair・分岐系統部分 | 更新する |
| docs/D2/detailed-design/conversation-message-model.md | 分岐の規則、CT-10、CT-11、CT-11h | 更新する |
| docs/D2/TEST_STRATEGY.md | FR-125、CT-10、CT-11の説明 | 更新する |
| src/application/agent-runtime.ts | `pairAlreadyInBranch`の計算と判定への受け渡し | 削除する |
| src/application/peer-conversation-branch.ts | `pairAlreadyInBranch`入力とblock条件 | 削除する |
| src/infrastructure/persistence/postgres-runtime-persistence.ts | `conversationBranchContainsPair`の共有message探索 | 削除する |
| tests/unit/peer-conversation-branch.test.ts | `pairAlreadyInBranch`のunit test | 削除する |
| tests/integration/conversation-branch.test.ts | CT-11hのblock test、mirror重複block test | 許可testへ変更する |
| tests/integration/conversation-runtime-model.test.ts | `conversationBranchContainsPair`の探索test | 削除する |
| tests/unit/conversation-tree.test.ts | CTの既存test | 変更しない |
| docs/work/の既存記録 | Issue 420のレビュー・分析 | 更新しない（履歴） |

## 上流への反映

| 文書 | 反映内容 | 状態 |
|---|---|---|
| docs/D1/PROJECT_OVERVIEW.md | 分岐系統のsame-pair uniquenessは記述していない | 不要 |

## Scope

- FR-125、AC-33、ADR-26、DD-01、TEST_STRATEGYから祖先pair探索・分岐系統単位のsame-pair一意性を削除する。
- `conversationBranchContainsPair`、`pairAlreadyInBranch`とその判定を削除する。
- CT-11h（別のpairを経由して同じpairへ再到着する例）を許容するtestへ戻す。
- 同じpairの独立した新しいConversation、直接同じpairへの分岐禁止、その他のIssue 420の規則は維持する。

## Out of scope

- userが過去messageやinactive Conversationへ返信するためのルール変更。このIssueでは扱わない。
- 既存testの全面的なCT番号再採番。
- DBスキーマ、migration、新しい永続フィールドの追加。
- docs/D1の変更。

## Implementation notes

- 祖先pairの一意性のためのBFSと`conversationBranchContainsPair`を削除する。
- `pairAlreadyInBranch`はruntimeとbranch判定の入力から削除する。
- 直接同じpairへの分岐禁止は、真の第三者から作るpair `{s,t}`の規則から自動的に満たされる。文書には明示して残す。
- CT-11hをCT-11の許可例として戻し、integration testで新しいConversationが作られることを確認する。
- `mirror start`の重複確認は祖先pairの禁止の一部なので削除し、以前の許可挙動へ戻す。
- Issue 420で導入したroot、現在のAgent、他Agent所有Conversationのparticipant解決規則は変更しない。

- 実装メモ: BFS・`pairAlreadyInBranch`を削除し、CT-11hを許可するtestへ戻した。mirror開始の重複ブロックも削除した。DBスキーマ・migration・新しい永続フィールドは追加していない。
- レビュー記録: `docs/work/reviews/2026-12-24-issue-421.md`
- spec-analyze: `docs/work/analyze/2026-12-24-421-change.md`

## Acceptance criteria

- [x] AC-421-1: 正の文書に祖先・message共有グループ単位のsame-pair一意性がなく、`botA-botB → user-botB → botA-botB`を許容する。
- [x] AC-421-2: `conversationBranchContainsPair`と`pairAlreadyInBranch`が実装・testから削除され、DBスキーマや新しい永続フィールドを追加していない。
- [x] AC-421-3: CT-11hの再到着テストとmirror開始テストが許可を確認し、直接same-pair分岐禁止の既存ルールは維持されている。
- [x] AC-421-4: 関連test、全test、型検査が成功し、trace_checkの既存ERROR/WARNに今回の差分由来のものがなく、spec-analyze changeでCRITICAL/HIGHがない。
- [x] AC-421-5: 他の文書・CT範囲に古い分岐系統・祖先pairの記述が残らない。

## Tests

- `tests/integration/conversation-branch.test.ts`: CT-11hの分岐が成功し、祖先と同じpairの新しいConversationが作られること
- `tests/integration/conversation-branch.test.ts`: mirror開始が許可されること（削除したblock testの置き換え）

