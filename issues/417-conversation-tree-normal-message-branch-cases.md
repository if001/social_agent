---
created_at: 2026-12-23
status: done
type: change
plan: []
requirements: [FR-125, AC-38]
requires: agent
---

# 417 通常会話メッセージから始まったConversationの分岐ケースを整理する

## Background

CT-14は、最初の例`U0（userの通常会話メッセージ） -> A1（botAの返信）`がCT-6と重複し、bot通常会話メッセージからbot-bot会話を始める例だけが新しかった。

CT-13で始まったuser-botA会話の後に、最後のmessageから新しいConversationへ分岐するケースも会話の分類として必要である。既存のCT-7は`U1`（userの通常会話メッセージ）から始まった会話だけを例示していた。

## Dependencies

なし。

## Scope

- CT-14からuser通常会話メッセージ→bot返信の重複部分を除き、bot通常会話メッセージ→bot返信だけにする。
- 通常会話メッセージから始まったuser-botA会話の分岐として、CT-15、CT-16、CT-17を追加する。
  - CT-15: 最後のbotAメッセージ`A2`からbotA-botBを開始する。`A2`は新しいConversationのrootであり、両方のConversationに属する。
  - CT-16: 最後のuserメッセージ`U3`からuser-botBを開始する。`U3`は新しいConversationのrootであり、両方のConversationに属する。
  - CT-17: 長く続いた通常会話から始まった会話の最後のuserメッセージ`U4`から、CT-16と同じ形でuser-botBを開始する。
- 通常会話メッセージから始まるケースの分類（user-bot、bot-user、bot-bot）と、通常会話から始まった会話も継続・分岐規則を適用することを明記する。
- CTの範囲をCT-1〜CT-17へ更新し、Unit / Integration / Systemのtrace表を合わせる。
- CT-15、CT-16、CT-17のConversation Tree構造testを追加する。
- CT-14から削除するuser通常会話メッセージのtest名を、CT-14に依存しない形へ変更する。

## Out of scope

- 新しい分岐のRuntime実装と、そのSystem / Integration test。既存CT-7もTree構造のUnit testだけである。
- CT-1〜CT-13の意味の変更。
- Conversation rootや参与者の規則変更。
- `docs/D1/`の変更。

## 差分

| 種別 | ID | 内容 | 文書 |
|---|---|---|---|
| MODIFIED | AC-38 | CTの範囲をCT-1〜CT-17へ更新する | docs/D2/REQUIREMENTS.md |
| ADDED | CT-15 | 通常会話から始まったuser-botAの最後のbotAメッセージからbotA-botBを開始する | docs/D2/detailed-design/conversation-message-model.md |
| ADDED | CT-16 | 通常会話から始まったuser-botAの最後のuserメッセージからuser-botBを開始する | docs/D2/detailed-design/conversation-message-model.md |
| ADDED | CT-17 | 長く続いた通常会話から始まりの会話の最後のuserメッセージからuser-botBを開始する | docs/D2/detailed-design/conversation-message-model.md |

## 影響範囲

検索した語：`CT-14`、`CT-1〜CT-14`、`通常会話メッセージ`、`user-bot`、`bot-user`、`bot-bot`

| 場所 | 内容 | 対応 |
|---|---|---|
| `docs/D2/detailed-design/conversation-message-model.md` | CT-14と通常会話起点の分岐ケース | CT-14を限定しCT-15〜17を追加 |
| `docs/D2/REQUIREMENTS.md` | AC-38のCT範囲 | CT-1〜CT-17へ更新 |
| `docs/D2/TEST_STRATEGY.md` | AC-38の範囲とCT test matrix | CT-14修正、CT-15〜17追加 |
| `docs/D2/DEBUG_UI.md` | Conversation TreeのCT範囲 | CT-1〜CT-17へ更新 |
| `tests/unit/conversation-tree.test.ts` | CT-14のUnit test | user通常会話例をCT-6へ委ねる |
| `tests/unit/conversation-tree.test.ts` | CT-15〜17のTree構造test | 追加 |
| `tests/system/active-conversation-preference.test.ts` | CT-14を名乗るuser通常会話test | CT-14の名前を外す |
| `tests/integration/conversation-normal-message.test.ts` | CT-14を名乗るuser通常会話test | CT-14の名前を外す |

## 上流への反映

なし（D1は変更しない）。

## Acceptance criteria

- [x] AC-417-1: CT-14はbot通常会話メッセージ→bot返信だけを扱い、user通常会話メッセージ→bot返信はCT-6を参照する。
- [x] AC-417-2: CT-15、CT-16、CT-17が会話ツリーの図と期待結果を持つ。
- [x] AC-417-3: 通常会話メッセージから始まるstartの分類と、通常会話から始まった会話の継続・分岐規則が明記される。
- [x] AC-417-4: CT-15〜17のConversation Tree構造testが独立して成功する。
- [x] AC-417-5: CT-1〜CT-17の参照が正の文書とtest名で一致する。

## Tests

- AC-38, NFR-12: `tests/unit/conversation-tree.test.ts`でCT-14のbot-bot開始とCT-15〜17の分岐構造を確認する。

## 実装メモ

- CT番号は既存の参照を壊さないよう振り直さない。CT-14を限定し、CT-15〜CT-17を追加した。
- 通常会話メッセージから始まる会話を最初の返信方向で分類する表を追加した。
- CT-15〜CT-17はConversation Treeの構造Unit testだけを追加する。Runtimeの新しい分岐実装はScope外とする。
- AC-38のUnit / Integration / SystemはCT集合の各層でのTraceを指し、各CTを全層でtestする意味ではない。CT-15〜17はTree構造のUnit testで確認する。CT-15〜17のRuntime分岐実装はScope外とする。
- user通常会話メッセージへのbot返信を扱っていたtestはCT-14を名乗らないようにした。CT-14を名乗るtestはbot通常会話メッセージへのbot返信に限定した。
- 検証: `./node_modules/.bin/tsc --noEmit`成功、対象Unit 17件成功、全Unit 70ファイル・495件成功、対象System 11件成功、対象Integration 4件成功。
- trace_checkのERROR 3件・WARN 15件は既存の別Issue・既存test由来。今回の変更ファイルにはない。
- レビュー記録: `docs/work/reviews/2026-12-23-issue-417.md`
- spec-analyze: `docs/work/analyze/2026-12-23-417-change.md`
