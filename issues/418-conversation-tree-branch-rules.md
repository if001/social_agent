---
created_at: 2026-12-23
status: done
type: change
plan: []
requirements: [FR-125, AC-38]
requires: agent
---

# 418 Conversation Treeの分岐規則と通常会話起点の分岐ケースを確定する

## Background

Conversation Treeの分岐規則を次の2点で整理する。

- 新しいConversationへの分岐は、分岐時点の最後のメッセージへの返信でだけ行う。
- 分岐元のConversationと同じparticipant pairの新しいConversationへは直接分岐できない。participantが最後のメッセージへ返信した場合は継続であり、新しいConversationを作らない。

通常会話メッセージから始まったuser-botAの会話でも、最後のuserメッセージ`U3`への返信`B1`から、user-botBとbotA-botBの両方を開始できる。user-botBは`U3`をroot、botA-botBは`B1`をrootとする。直接の分岐元と分岐先のpairはどちらも異なる。

## Dependencies

なし。

## Scope

- `conversation-message-model.md`に分岐の規則を明記する。
- CT-8を、participantと第三者のどちらも最後のメッセージ以外から分岐できない形へ拡張する。
- CT-12に、第三者が最後のメッセージへ返信して開始するpairは、最後のメッセージの送信者と第三者のpairであることを明記する。
- CT-16の後に、user-botBの最初のbotメッセージ`B1`からbotA-botBを開始するCT-18を追加する。
- botA-botBの最後のメッセージがbotAのとき、第三者のuserがuser-botAを開始するCT-19を追加する。
- CT-18、CT-19のConversation Tree構造Unit testを追加する。
- CTの範囲をCT-1〜CT-19へ更新する。

## Out of scope

- Runtimeの分岐実装変更とSystem / Integration test追加。
- CT-1〜CT-7、CT-9〜CT-11、CT-13〜CT-17の既存の図の意味変更。
- `docs/D1/`の変更。

## 差分

| 種別 | ID | 内容 | 文書 |
|---|---|---|---|
| MODIFIED | FR-125 | 最後のメッセージだけの分岐、参与者の継続、第三者のpair、直接同じpairへの分岐禁止を明記する | docs/D2/REQUIREMENTS.md |
| MODIFIED | AC-33 | participantの継続、third-party pair、同じpairへの直接分岐禁止を確認する | docs/D2/REQUIREMENTS.md |
| MODIFIED | AC-38 | CTの範囲をCT-1〜CT-19へ更新する | docs/D2/REQUIREMENTS.md |
| MODIFIED | CT-8 | 第三者の過去メッセージへの返信も分岐できないこと、participantの最後のメッセージへの返信は継続であることを明記する | docs/D2/detailed-design/conversation-message-model.md |
| MODIFIED | CT-12 | 第三者が作る新しいpairは最後のメッセージの送信者と第三者であることを明記する | docs/D2/detailed-design/conversation-message-model.md |
| ADDED | CT-18 | user-botBの最初のbotメッセージB1から、botA-botBを同じB1をrootとして開始する | docs/D2/detailed-design/conversation-message-model.md |
| ADDED | CT-19 | 最後のメッセージがbotAのbotA-botBから、第三者のuserがuser-botAを開始する | docs/D2/detailed-design/conversation-message-model.md |

## 影響範囲

検索した語：`CT-1〜CT-17`、`CT-8`、`CT-12`、`CT-16`、`分岐`、`pair`

| 場所 | 内容 | 対応 |
|---|---|---|
| `docs/D2/detailed-design/conversation-message-model.md` | 分岐規則とCT-8、CT-12、CT-18、CT-19 | 更新、追加 |
| `docs/D2/REQUIREMENTS.md` | FR-125、AC-33、AC-38 | 分岐規則とCT範囲を更新 |
| `docs/D2/TEST_STRATEGY.md` | AC-38とCT test matrix | 更新、CT-18/19追加 |
| `docs/D2/DEBUG_UI.md` | Conversation TreeのCT範囲 | CT-1〜CT-19へ更新 |
| `tests/unit/conversation-tree.test.ts` | CT-8、CT-12、CT-18、CT-19 | 更新、追加 |

## 上流への反映

なし（D1は変更しない）。

## Implementation notes

- CT-18のbotA-botB rootは`B1`であり、`U3`ではない。CT-16のuser-botB root`U3`とは別のConversationである。
- CT-19はCT-12の対称なケースとして、最後のメッセージの送信者がbotAの場合の第三者のuserの分岐を確認する。
- CT-18、CT-19はTree構造のUnit testで確認する。Runtimeの分岐実装はScope外とする。

## Acceptance criteria

- [x] AC-418-1: 分岐は最後のメッセージからだけ行い、直接同じparticipant pairへの分岐はできないことが正の文書に明記される。
- [x] AC-418-2: CT-8とCT-12の期待に、最後のメッセージ以外の拒否、participantの継続、第三者pairの規則が反映されている。
- [x] AC-418-3: CT-18で、user-botBのB1をrootにbotA-botBを開始できる。U3をrootにするbotA-botBは作らない。
- [x] AC-418-4: CT-19で、botA-botBの最後のbotAメッセージから第三者のuserがuser-botAを開始できる。
- [x] AC-418-5: CTの範囲とtest matrixがCT-1〜CT-19で一致し、Unit testが成功する。

## Tests

- AC-38, NFR-12: `tests/unit/conversation-tree.test.ts`でCT-8の分岐判定、CT-12のthird-party pair、CT-18とCT-19のConversation Tree構造を確認する。

## 実装メモ

- 分岐の規則を`conversation-message-model.md`のConversation Tree直下に追加した。同じpairへの直接分岐の禁止、最後のメッセージだけの分岐、独立した同じpairの開始との区別、別pair経由で同じpairへ再到着する場合はこの禁止に含まれないことを明記した。
- CT-8はparticipantと第三者の両方について、最後でないメッセージからの分岐を拒否する。participantが最後のメッセージへ返信した場合は継続する。
- CT-12は、第三者が最後のメッセージへ返信して開始するpairが、最後のメッセージの送信者と第三者であることを明記した。
- CT-18はCT-16のuser-botBから、B1をrootとするbotA-botBへ分岐する。U3はbotA-botBのrootにしない。
- CT-19は最後のメッセージがbotAのbotA-botBから、第三者のuserがuser-botAを開始する形である。
- CT-18、CT-19はTree構造のUnit testで確認する。Runtime分岐実装はScope外とする。
- 検証: `./node_modules/.bin/tsc --noEmit`成功、対象Unit 19件成功、全Unit 70ファイル・497件成功。trace_checkの既存ERROR 3件/WARN 15件は変更前からのもの。
- レビュー記録: `docs/work/reviews/2026-12-23-issue-418.md`
- spec-analyze: `docs/work/analyze/2026-12-23-418-change.md`
