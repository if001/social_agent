---
created_at: 2026-12-10
status: done
type: change
plan: []
requirements: [FR-51, NFR-12]
requires: agent
---

# 263 応答前G3のTask監査とstale設定化・reply先修正

## Background

応答前G3はmodelを直接呼び、G3Task/監査を残していなかった。
staleは5分固定で、replyはOutbox envelope.idをDiscord messageIdとして扱っていた。

## Scope

- G3Service.investigateでG3Taskを保存・claim・complete
- 応答前predictionを保存し、afterResponseで二重保存しない
- g3 input phase=pre-response
- Debug UIのEvent詳細にG3 phase/finding/hypothesisを表示
- RECONSIDERATION_STALE_MS環境変数を追加
- reply先をconversation_messagesのexternalMessageId/channelIdから取得

## Acceptance criteria

- [x] AC-263-1: 応答前G3がg3_tasksに残る。
- [x] AC-263-2: Debug UIでphaseを確認できる。
- [x] AC-263-3: staleを環境変数で設定できる。
- [x] AC-263-4: 実際のDiscord messageId/channelへreplyできる。
- [x] AC-263-5: 全testが通る。
