---
created_at: 2026-12-17
status: doing
type: change
plan: []
requirements: [FR-126]
requires: agent
---

# 349 idle Eventのperson subjectをGateの選択から決める

## Background

idle EventはsubjectIdを持たない。ContextLoaderはevent.payload.subjectIdがある場合だけPersonBasicKnowledgeとPersonKnowingProfileを作るため、idleでは基本情報・人物像・MemoryのAttentionCandidateが作られず、active Concernだけが候補になる。

## Scope

- IdleConversationGateがpeerを再開・開始する場合は、そのpeerをidle Eventのsubjectにする。
- peerを選ばず通常のchannel / user応答へ進む場合は、`user-main`をsubjectにする。
- subjectを決めた後にContextLoaderのperson情報を作り直し、その入力でDesire Selectorを実行する。
- Gateが選んだConversationの候補を入力に残す。
- EventのsubjectとEvent Subjectを保存する。

## Out of scope

- IdleConversationGateのモデル判定方針の変更。
- PersonBasicKnowledgeの抽出方法の変更。
- ConcernLifecycleの変更。

## Acceptance criteria

- [ ] AC-1: peerを選ぶidle Eventでは、peerのsubjectでPersonBasicKnowledgeとPersonKnowingProfileが読み込まれる。
- [ ] AC-2: peerを選ばないidle Eventでは、`user-main`をsubjectにしたperson情報が読み込まれる。
- [ ] AC-3: Gateが選んだConversation候補を、person情報の再読み込み後も保持する。
- [ ] AC-4: idle EventのsubjectがEventとsnapshotへ保存される。
- [ ] AC-5: testが通る。

## Tests

- FR-126: idle resumeがpeer subjectを選ぶ。
- FR-126: idle ignoreがuser-main subjectを選ぶ。
- unit testでContextLoaderがsubject付きidleをperson情報付きで読み込む。
