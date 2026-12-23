---
created_at: 2026-12-23
status: created
type: change
plan: []
requirements: [FR-125]
requires: human
---

# 420 Conversation分岐先のrootと分岐ruleの未決を確定する

## Background

Issue 419のテストケース再整理で、第三者が最後のメッセージへ返信して新しいConversationを開始するとき、分岐先のrootを2通り記載していることが明らかになった。

- CT-11: 分岐元の最後のメッセージをrootとして共有する。分岐元と分岐先の両方に所属する
- CT-12: 第三者の返信メッセージを新しいConversationのrootにする。分岐元の最後のメッセージは分岐先に含めない

`docs/D2/REQUIREMENTS.md` FR-125と`docs/D2/ARCHITECTURE.md` ADR-26は、途中の分岐禁止と第三者の最後への返信は記述するが、どちらのrootを使うかとその条件を記述していない。実装は`src/infrastructure/persistence/postgres-runtime-persistence.ts`で返信先の最後のメッセージをrootにしており、現在は共有root側だけが実装されている。

## Dependencies

- Issue 419（done）

## Scope

- 第三者が最後のメッセージへ返信して開始するConversationのrootを、共有rootと第三者の返信rootのどちらにするか決める。両方を使う場合はその条件を決める。
- 決めたrootをFR-125、ADR-26、`conversation-message-model.md`、`TEST_STRATEGY.md`へ反映する。
- CT-11とCT-12のどちらを残すか、両方を残すかを決める。
- 分岐後も元Conversationをparticipantの返信で継続できることを明記する。
- 同じpairの独立した新規Conversationを許す条件を、既存のactive上限との関係で明記する。

## Out of scope

- Runtime実装の変更とtest追従。このIssueの決定後に別Issueで行う。
- 過去Issueの修正。
- `docs/D1/`の変更。ルール変更がD1に及ぶ場合は別途承認を得る。

## 過不足の候補

- `同じpairの独立した新規Conversationは分岐ではない` は、最後のメッセージの送信者sと真の第三者tからpair {s,t}を作る規則から自動的に従う。禁止を明記することは有効だが、独立した規則ではない。
- 「participantが過去のメッセージへ返信する分岐は禁止」は「分岐元はその時点の最後のメッセージだけ」で既に扱われる。
- ルール案は「分岐後も元のConversationが継続できる」を明示していない。テストケースは継続を期待している。

## Acceptance criteria

- [ ] AC-420-1: rootの選び方と、共有root・第三者の返信rootのどちらを使う場合の条件が決まっている。
- [ ] AC-420-2: 分岐先のroot、元のConversationの継続、独立したsame pairの新規Conversationの条件がFR-125と関連文書へ反映されている。
- [ ] AC-420-3: CT-11とCT-12の扱いが決まり、CTA範囲が更新されている。
- [ ] AC-420-4: 決定した仕様に合わせてtestを作り直す作業が別Issueとして記録されている。

## Tests

- なし（仕様決定のIssue。決定後にtestを作り直す）。
