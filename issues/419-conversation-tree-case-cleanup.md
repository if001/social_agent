---
created_at: 2026-12-23
status: done
type: change
plan: []
requirements: [FR-125, AC-38]
requires: agent
---

# 419 Conversation Treeのテストケースを分岐規則から再整理する

## Background

Conversation TreeのテストケースはCT-1〜CT-19まで追加され、通常会話メッセージからの開始、通常会話起点の会話の分岐、通常メッセージへの返信などが、似た図を複数繰り返す形になっている。分岐規則を基準に、重複するケースを統合し、規則ごとに読める一覧へ整理する。

今回のルール：

- pairは順序を持たない。A-BとB-Aは同じpair
- 分岐元は、その時点の会話の最後のmessageだけ
- 最後のmessageの送信者をs、返信者が真の第三者tなら、新しいConversationのpairは{s,t}
- 参与者が最後のmessageへ返信すると継続。participantが過去のmessageへ返信する分岐と、inactive Conversationからの分岐は禁止
- 同じpairの独立した新規Conversationは、分岐ではなく新しいrootからの開始なので対象外
- A-BとB-AのpairからA-BとB-AのConversationは分岐できない

## Dependencies

なし。

## Scope

- `docs/D2/detailed-design/conversation-message-model.md`のConversation Treeテストケースを、分岐規則から再整理する。
- 重複する派生ケースを1つのparametrizedなrule caseへ統合し、CT番号を振り直す。
- 現在文書化されている全pair・start・branch例を新しいケース一覧へ対応付ける。
- CTの範囲を新しい番号に合わせて正の文書で更新する。
- 実装とtestは変更しない。testの追従は次の作業で行う。

## Out of scope

- `tests/`の変更、test名の更新、testの再実行。
- Runtime実装の変更。
- `docs/D1/`の変更。
- 現在の分岐ruleにない新しい規則の決定。過不足はIssueと最終報告に記録する。

## Implementation notes

- 既存CTの番号は維持しない。分岐規則の一覧に合わせてCT-1〜CT-12へ整理する予定。
- 通常会話起点の分岐例は、独立したCTを重ねず、CT-11の入力表としてまとめる。
- rootを最後のmessage共有とする型と、第三者の返信messageをrootとする型は、既存の両方を残す。どちらを選ぶかは今回のruleに明記されていないため、最終報告で確認する。

## Acceptance criteria

- [x] AC-419-1: 分岐規則を先に示し、テストケースが規則ごとに読める構成になっている。
- [x] AC-419-2: 同じ規則の派生例は1つのcase内の入力表にまとめ、同じ図を繰り返さない。
- [x] AC-419-3: 通常会話からの開始、通常会話起点の分岐、複数回の分岐、同じpairの禁止、独立したsame pair、inactiveを新しいCT一覧で扱う。
- [x] AC-419-4: 正の文書にあるCT番号と範囲が新しいCT一覧に一致する。
- [x] AC-419-5: Runtime、test、設定ファイルを変更していない。

## Tests

- なし（ドキュメント整理のみ。testは次の作業で新しいCT一覧に合わせて作り直す）。

## 旧CT対応

| 旧CT | 新CT | 内容 |
|---|---|---|
| CT-1 | CT-1 | 同一メッセージは1ノード |
| CT-2 | CT-2 | 複数rootと親不明root |
| CT-9 | CT-3 | 3人のConversationを作らない |
| CT-10 | CT-4 | active Conversation数はbot-botだけ |
| CT-11 | CT-5 | inactiveの履歴と返信禁止 |
| CT-3、CT-4 | CT-6 | 同じpairの独立したConversation |
| CT-6 | CT-7 | user通常会話からuser-bot開始 |
| CT-13 | CT-8 | bot通常会話からbot-user開始 |
| CT-14 | CT-9 | bot通常会話からbot-bot開始 |
| CT-8、CT-5の分岐条件 | CT-10 | 分岐できるのは最後への第三者の返信だけ |
| CT-7、CT-12、CT-15、CT-16、CT-17、CT-18、CT-19 | CT-11 a〜g | 最後の送信者と第三者のpair。通常会話起点、複数turn、連続分岐を含む |
| CT-5 | CT-12 | 第三者の返信を新しいrootにする型 |
| なし | CT-11 h | 別pairを経由して同じpairへ再到着する例 |

## 実装メモ

- テストケースを規則ごとに再構成し、制約・通常開始・分岐の3分類とした。
- 同じ規則の派生例はCT-11の入力表にまとめた。旧CT-7/12/15/16/17/18/19を個別ケースとして数え直さない。
- CT-18の「user-botBからbotA-botB」とCT-16の「U3からuser-botB」はCT-11のe・fで同じ図の連続として示す。botA-botBのrootはB1であり、U3ではない。
- 通常会話起点の分岐（CT-11 d〜g）と複数turn後の分岐（同g）を同じpair規則の行として残した。
- CT-11 hは、直接分岐では禁止されない同一pairへの再到着を示す。
- CT-11（最後のmessageを共有rootとする）とCT-12（第三者の返信messageをrootとする）は、分岐条件ではなくrootの選び方が異なる。どちらを選ぶかは規則に明記されていないため、両方を残して要確認とした。
- `docs/D2/TEST_STRATEGY.md`のCT matrixと範囲、`docs/D2/REQUIREMENTS.md`のAC-38、`docs/D2/DEBUG_UI.md`のCT範囲をCT-1〜CT-12へ更新した。
- `tests/`、Runtime、設定ファイルは変更していない。テスト名は旧CT番号のまま。
- ルールへの追加候補:
  - 分岐先のrootを、元の最後のメッセージと共有するか、第三者の返信messageにするか
  - 同じpairの独立した新規Conversationを許す条件（既存のactive上限との関係）
  - 分岐後も元Conversationをparticipantの返信で継続できること
- 現在の組み合わせでは「直接同じpairへの分岐禁止」は、最後の送信者sと真の第三者tからpair={s,t}を作る規則から自動的に従う。明記して損はない。
- レビュー記録: `docs/work/reviews/2026-12-23-issue-419.md`
- spec-analyze: `docs/work/analyze/2026-12-23-419-change.md`
- rootの選び方などの未決はIssue 420として切り出した。
