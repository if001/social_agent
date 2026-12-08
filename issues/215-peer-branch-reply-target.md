---
created_at: 2026-12-09
status: done
type: bug
plan: []
requirements: [FR-94, FR-125]
requires: agent
---

# 215 peer返信のbranch判定とactive上限

## Background

同じpeer/threadにactive Conversationがあるとき、返信先がactive Conversationの
message群に含まれない場合でも、その返信をactive Conversationへ統合していた。
また、peer全体のactive上限に達している場合の新規rootをno-actionにできなかった。

## Scope

- 返信先 `referencedMessageId` がactive Conversationのmessage群に含まれるか判定
- 含まれない返信はAgent Coreを実行せずno-external-action
- 同一peerのactiveが1件でも、新しいrootは開始しない
- peer全体のactive上限をAgentRuntimeへ渡し、空きがない新規rootをno-action
- 回帰test

## Acceptance criteria

- [x] AC-215-1: 同じpeerのactive中、別branchへ返信しない。
- [x] AC-215-2: 返信先がactive Conversation内なら継続する。
- [x] AC-215-3: active上限で新規rootを開始しない。
- [x] AC-215-4: 関連testが通る。
