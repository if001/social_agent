# Concern / Goal の context 方針

日付: 2026-12-04  
状態: 方針メモ（コード変更なし）  
関連: [Issue 172](../../issues/172-concern-goal-context-enrichment.md)

## 決定

- 第一段階では Context Scout を導入しない
- Concern は決定的な context 組み立て + 単一 LLM を維持する
- Goal は単一 LLM + 決定的 context を維持する
- Goal は原則 Web を使わない
- Scout は第二段階で、必要な経路だけ決定的条件で起動する

## データから見えたこと

直近の Concern / Goal は抽象語だけでなく、現在の会話の作業手順に閉じている。

- Concern: 0.5秒基準、予測の的中率、顔なじみの測り方
- Goal: 13:41台の文言照合、単独先決定の切り分け

原因は prompt だけでなく、生成入力に具体物がないこと。

## 入力不足

### Concern

- parent は focus / motiveKinds だけ
- 親の根拠Memory、Activity、失敗、未解決点、closeReason がない
- formationMemories を create に渡していない
- Web記事は直接入力にない
- explorationCandidates はラベルだけ

経路別の不足:

- independent: 外部の具体物が薄い
- deepen: 親の根拠・未解決点がない
- bridge: 共有性質の具体例がない
- distant: 領域ラベルだけ
- concern-formation: observation summary だけ
- concern-due / post-event / reflection: 親の根拠・活動履歴が不足

### Goal

入力は投稿、Self、Mood、Relationship、Concern focus 3件、
recentInteractions 4件、Memory 3件、culture。

不足:

- 現在のConcern本文・根拠・未解決点
- 投稿に関連する具体的Memory
- ユーザーの過去文脈
- 具体的な対象・比較対象
- Goal達成条件

### recentInteractions が空になる原因

`PostgresObservationGateContext` は、同じ `subjectId` の
**完了済み message-received Event** を最大3件取得し、
`eventSubjects` と完了 Run を join している。

次の場合に空になる。

- その相手との初回 root
- 過去に inbound message-received Event がない
- `eventSubjects` に subject 行がない
- subjectId が undefined / 不一致
- 過去 Run が未完了

`conversation_messages` や outbound 応答は直接見ていない。
そのため会話が続いていても、条件を満たす inbound Event がなければ空になる。

## Goal の Web

原則不要。

Goal は「この会話で何を得たいか」であり、調査計画ではない。
Webを入れると Goal が調査に寄り、会話の即時性が失われる。

例外:

- 投稿が未知の外部対象を名指ししている
- その対象を知らないと Goal が成立しない
- 短い検索1回で足りる

例外でも渡すのは対象名・出典・要点1〜2文だけ。

## Context Scout

### 使わない段階

まず入力・prompt・skill を修正する。

- 親の根拠・Activity
- Web snippet
- Event Experience facts
- 具体候補
- Goal の現在Concern・Memory

を追加し、具体性を評価する。

### 使う場合

常時ではなく、決定的条件で起動する。

- deepen: 親の根拠・Activity が不足
- bridge / distant: 具体候補がない
- concern-formation: 利用可能な材料が不足
- independent / Goal: 起動しない

Scout の制約:

- 読み取り専用
- 最大2〜3 Tool call
- Webは最大1ページ、要約のみ
- 書込み・schedule・delivery toolは渡さない
- 取得できなければ現在の context で生成
- 取得事実と未確認情報を分離
- 最終出力にIDを出さない

## 注入する context

### Concern

- 親の focus / motiveKinds / closeReason
- 最近の Activity
- 根拠Memory
- 失敗した方法、未解決点
- observation / experience / Desire
- Event Experience facts
- 意味検索Memory
- Web snippet
- 具体候補（名前・説明・例）

### Goal

- 現在の投稿
- active Concern 本文
- 根拠Memory 3〜5件
- recentInteractions
- Relationship
- 必要ならWeb snippet 1件

## Prompt 制約

- 入力の具体物を最低1つ使う
- 入力にない事実・固有名詞を作らない
- focus / goal に対象と行為を含める
- 「あり方」「関係性」「仕組み」「可能性」「本質」だけにしない
- 何が確認できたら達成かを一文で表す

## 検証

- formationMemories が create 入力に使われる
- 具体候補が bridge / distant に入る
- recentInteractions の空条件を再現できる
- Goal が Web なしで具体物を捏造しない
- 抽象語だけの focus / goal を repair / reject する
- Scout の call 上限、失敗時 fallback
