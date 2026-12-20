---
created_at: 2026-12-20
status: done
type: bug
plan: []
requirements: [FR-9, FR-43, FR-129]
requires: agent
---

# 388 Relationship Toolをidle/peer起点の現在相手へ解決する

起点: [再レビュー](../docs/work/reviews/2026-12-20-emotion-motivation-implementation-review-2.md) H5

## Background

`relationship_search`は`userMainSubjectId`に固定されている。`interaction_context_get`はEvent actorを探し、見つからなければ直近のhuman actorへfallbackする。Schedulerが作るidle/peer開始Eventにはactorがないため、peer相手のRelationshipではなくowner userを見てしまう。

## Scope

- idle再開・peer initiation・peer message-receivedで、現在のConversation counterpartまたはidle subjectのRelationshipを取得する。
- `relationship_search`と`interaction_context_get`の対象を、現在のEvent/Runtime-bound Conversationから解決する。
- owner userのRelationship取得経路を維持する。
- 複数peerが存在する場合に現在の相手だけを返す。
- testと設計メモを更新する。

## Out of scope

- 第三者Relationshipの全件列挙。
- Relationshipの自動更新。
- 新しいRelationship保存形式。

## Implementation notes

- Event actorがあればそれを優先し、なければConversation counterpart、idle subjectの順に解決する。
- `relationship_search`はcurrent subjectをRuntimeから束縛し、Tool入力にIDを要求しない。
- peer initiationでまだConversationがない場合は、Runtimeが束縛した開始先を使う。
- 対象が解決できない場合はowner userへfallbackせず、Relationshipなしを返す。

## Acceptance criteria

- [x] AC-1: idle/peer起点Eventで現在のpeerのRelationshipが取得できる。
- [x] AC-2: owner userのRelationship取得は壊れない。
- [x] AC-3: 複数peerのとき現在の相手だけを返す。
- [x] AC-4: actor不明時にowner userへ誤fallbackしない。
- [x] AC-5: testと設計メモが更新される。

## Tests

- FR-129: idle再開とpeer initiationで現在のpeer Relationshipが返る。
- FR-43: `relationship_search`が現在のEvent counterpartを参照する。

## 実装メモ

- Runtime-bound subjectをDeepAgentHarnessからproduction invoker、DeepAgentToolRunContext、ToolRegistryへ渡すようにした。
- relationship_search/interaction_context_getはcontext.subjectIdを優先し、ownerへの誤fallbackをしない。
- idle再開と非idle peer initiationの両方でsubjectIdを注入する。
- レビュー記録: [2026-12-20-issue-388](../docs/work/reviews/2026-12-20-issue-388.md)

## 実装メモ

- Runtime-bound subjectをDeepAgentHarness、production invoker、DeepAgentToolRunContext、ToolRegistryへ通した。
- relationship_searchは現在のsubjectだけを返し、interaction_context_getはsubjectIdをEvent actorより優先する。
- idleに加え非idleのpeer initiationでもsubjectIdを注入する。
- レビュー記録: [2026-12-20-issue-388](../docs/work/reviews/2026-12-20-issue-388.md)
