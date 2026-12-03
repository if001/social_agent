# Concern / Goal の context と生成方式

日付: 2026-12-04  
状態: 方針メモ（コード変更なし）

## 背景

Concern と Conversation Goal が、直近会話のメタ手続きに閉じた長い表現になりやすい。
原因は prompt だけでなく、生成前の入力に具体物が不足していること。

## 確認したデータ

直近の Concern は、抽象語だけでなく「現在の会話の作業手順」に閉じている。

- 0.5秒基準の検証対象
- 書く瞬間の「役立ちそう」予測と的中率
- 会話ゼロの顔なじみの測り方

Goal も時刻・手順・切り分けに閉じたものが多い。

- 13:41台文言の突き合わせ
- 0.5秒単独先決定の扱い

## 現状の入力不足

### Concern

- `parent` は focus と motiveKinds だけ
- 親の活動履歴、根拠Memory、失敗、未解決点、closeReason がない
- `formationMemories` を取得しても `ConcernLifecycle.create` に渡していない
- Web記事は直接入力にない（Memory化された場合だけ間接的に入る）
- `explorationCandidates` はラベルだけで、具体例がない

経路別:

- independent: 直近経験・Memory・Desire中心。外部の具体物が薄い
- deepen: 親の focus / motiveKinds だけでは具体化できない
- bridge: 共有する性質の具体例がない
- distant: ランダムな領域ラベルだけ
- concern-formation: observation summary のみ
- concern-due: 親の根拠・観測facts・現在Desireが不足
- post-event / reflection: 親の根拠・活動履歴が不足

### Goal

- 投稿本文、Self、Mood、Relationship
- Concern focus 3件
- recentInteractions 4件
- Memory 3件
- culture

不足:

- 現在のConcernの本文・根拠・未解決点
- 投稿に関連する具体的Memory
- ユーザーの過去文脈
- Goal達成条件
- 具体的な対象・比較対象

## Goal に Web は必要か

**既定では不要**。

Goal は「この会話で自分が何を得たいか」であり、調査レポートの目的ではない。
Web記事を入れると、Goal が調査計画に寄り、会話の即時性が失われる。

Web を使う例外:

- 投稿が未知の外部対象を名指ししている
- その対象を知らないと Goal 自体が成立しない
- 1回の短い検索で足りる

この場合も Goal に入れるのは記事全文ではなく、
対象名・出典・要点1〜2文だけにする。

通常の Goal 入力:

- 現在の投稿
- 現在の active Concern
- 関連Memory 3〜5件
- recentInteractions
- Relationship
- 必要なら直前のDesire

## 生成方式の判断

### 結論

**どちらか一方に全面移行せず、段階的に分ける。**

- Goal: 単一 LLM + 決定的な context 組み立て
- Concern: 決定的な context 組み立て + 単一 LLM
- Concern の一部経路だけ、必要なら読み取り専用 Context Scout

### Goal を軽量 Agent にしない理由

- 会話開始前に毎回 tool loop を回すと遅い
- Goal が調査計画へ膨らむ
- tool 選択のばらつきで監査・再現性が下がる
- Goal は数件の Memory と現在Concernで足りる

### Concern を単一 LLM のままにする理由

- まず入力不足を直す方が効果が大きい
- Web/検索は LLM に選ばせず、Runtime が決定的に取得できる
- prompt と入力の改善で具体化できる可能性が高い

### Context Scout を使う条件

次のいずれかで、決定的な取得だけでは材料が足りない場合。

- deepen
- bridge
- distant
- concern-formation で材料が空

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

- 親の focus / motiveKinds
- 親の closeReason
- 最近の Concern Activity
- 根拠Memory本文
- 失敗した方法
- 未解決の下位問い
- 現在の observation / experience / Desire
- 関連 Event Experience の facts
- 意味検索した Memory
- Web snippet（タイトル、出典、日付、要点）
- 具体候補（名前、説明、例）

### Goal

- 現在の投稿
- 現在の active Concern 本文
- 根拠Memory 3〜5件
- recentInteractions
- Relationship
- 必要なら1件のWeb snippet

## Prompt の制約

- 入力にある具体物を最低1つ使う
- 入力にない事実・固有名詞を作らない
- focus / goal に具体的な対象と行為を含める
- 「あり方」「関係性」「仕組み」「可能性」「本質」だけにしない
- 何が確認できたら達成かを一文で表す
- 既存の閉じたConcernと同じ表現を避ける

## 検証

- 親の根拠・Activity・Web snippet が create 入力に入る
- `formationMemories` が生成入力に使われる
- 抽象語だけの focus / goal を repair / reject
- Webなしで具体物を捏造しない
- Goal が対象 + 行為 + 達成条件を含む
- Scout の call 上限、失敗時 fallback

## 未決

- Web snippet を Concern の evidence Memory として保存するか
- Context Scout を Concern 全経路に使うか、deepen/bridge/distant だけか
- Goal の Web 例外を許可する条件
- 具体性の判定を LLM judge にするか、ルールと人間評価の併用にするか
