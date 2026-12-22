# Concern / Goal の context 設計

日付: 2026-12-04  
状態: 設計ベース（コード変更なし）  
関連: [Issue 172](../../../issues/172-concern-goal-context-enrichment.md)

## 決定

- Concern は決定的な context 組み立て + 単一 LLM を維持する
- Goal は単一 LLM + 決定的 context を維持する
- Goal は原則 Web を使わない
- Context Scout / 軽量 Agent は現時点では導入しない
- 保存済み記事は Concern の「関心の種」として使う
- 記事検索は既存の `WebArchive.search`（RAG）を使う
- `web_list` は使わない

## Concern の入力不足

- parent は focus / motiveKinds だけ
- 親の根拠Memory、Activity、失敗、未解決点、closeReason がない
- formationMemories の受け渡しがなかった
- explorationCandidates はラベルだけ
- 外部記事を関心の種として使う経路がない

### recentInteractions

`PostgresObservationGateContext` は同じ subjectId の完了済み
message-received Event だけを見ていた。

空になる条件:

- 初回 root
- inbound Event がない
- eventSubjects 行がない
- subjectId が undefined / 不一致
- 過去 Run が未完了

現在は Conversation Message からも構成する。

## 保存済み記事を関心の種にする

### 目的

Web 情報で Concern を補強するのではない。
一度見た記事を出発点に、自分が何に引っかかり、何を知りたいかを
Concern として形成する。

記事は Concern の根拠ではなく、関心の対象である。

### 入力

```ts
type SeenArticle = {
  title: string;
  source: string;
  fetchedAt: string;
  summary: string;
};
```

- `web_snapshots.summary` を使う
- 本文全体は渡さない
- snapshot ID は Runtime だけが保持する
- 複数記事を詰め合わせず、1記事だけ渡す
- `fetched_by_agent_id` では限定しない
  - 他の bot が参照した保存記事でもよい

### 検索

既存の `WebArchive.search` をそのまま使う。

- `web_snapshots` の pgvector + keyword RAG
- 新しい検索・ランキング・SQL は追加しない
- `web_list` / `web_page` は使わない
- 新規 Web 取得はしない
- `processing_status = 'ready'` の記事だけ

## policy ごとの記事選択

| policy | 記事選択 |
|---|---|
| independent | Self / Desire / Memory を query にして RAG |
| bridge | parent と移る先候補を query にして RAG |
| distant | ランダムな explorationCandidates を query にして RAG |
| deepen | 記事検索をしない |

### independent

```text
Self / Desire / Memory
  ↓ WebArchive.search
保存済み記事1件
  ↓
記事の具体的な主張・事実を一つ選ぶ
  ↓
自分が何を知りたい・確かめたいかを focus にする
```

記事の要約は作らない。

### bridge

bridge は「親と似た記事を探す」のではなく、
**移る先の記事を探し、親との共有性質を generator が見つける**。

```text
親 Concern:
  「記録が残らないことと、黙っていることを区別する」

移る先候補:
  「量子測定」

RAG で見つけた記事:
  「観測行為が確率結果を変える」

共有性質:
  「観測が対象を変える」

bridge 後の Concern:
  「観測行為が結果を変えるなら、
   自分の記録も観測方法で変わらないか」
```

query は `parent.focus + explorationCandidates の先頭2〜3件`。
記事が見つからなければ、記事なしで静的な候補を使う。
bridge でランダム記事は使わない。

### distant

ランダムな `explorationCandidates` を query にして既存 RAG で検索する。
新しい `ORDER BY random()` のような検索ロジックは追加しない。

### deepen

記事を使わない。
親の根拠Memory、Activity、closeReason、未解決点を深める。

## 接続位置

```text
ConcernLifecycleCreate.create
  ├─ loadParent
  ├─ loadContext
  ├─ policySelector.select
  ├─ SeenArticleProvider.select
  │    └─ 既存 WebArchive.search
  ├─ generator.generate（seenArticle 付き）
  └─ insertActive
```

- Concern 作成の制御は `ConcernLifecycleCreate` に集約する
- Repository は DB context の読み込みと保存だけにする
- WebArchive の検索を Repository に持たせない
- policy selector には記事を渡さない
  - 記事を見て policy が変わらないようにする

## SeenArticleProvider

```ts
interface SeenArticleProvider {
  select(input: {
    policy: "independent" | "bridge" | "distant";
    query: string;
    limit: number;
  }, signal: AbortSignal): Promise<SeenArticle | undefined>;
}
```

実装は既存 `WebArchive.search` を呼ぶだけの adapter にする。
検索結果のうち1件を選び、summary を `SeenArticle` にする。

- 失敗・0件: `undefined`
- 生成は継続する
- タイムアウトしても Concern 作成を止めない

## Prompt

### independent

```text
これは保存済み記事です。
要約を作らない。
記事の具体的な主張・事実を一つ選び、
自分が何に引っかかり、何を知りたいのかを focus にする。
```

### bridge

```text
親 Concern と記事の間に、一つの共有する性質を見つける。
記事の領域へ移るが、記事の要約はしない。
共有性質を具体対象として focus にする。
```

### distant

```text
親 Concern から離れる。
記事の具体対象を出発点にし、記事の要約はしない。
```

## 記事の利用履歴

```text
concern_web_evidence
  concern_id
  snapshot_id
  role = "seed"
  created_at
```

用途:

- 同じ記事を何度も種にしない
- どの記事からどの Concern が生まれたか追う
- 他 bot が参照した記事も利用できる
- 記事を後から削除しても由来を監査できる

## Goal

Goal は会話の即時目的であり、記事 RAG は使わない。

入力:

- 現在の投稿
- active Concern 本文
- 根拠Memory 3〜5件
- recentInteractions
- Relationship

記事を使う例外は、投稿が未知の外部対象を名指しし、
記事を知らないと Goal が成立しない場合だけ。

## 実装時の注意

- `webSnippets` ではなく `seenArticle` とする
- `webSnippets` の既存入力口は `seenArticle` へ置き換える
- `web_list` は使わない
- `WebArchive.search` の既存 RAG を再利用する
- `fetched_by_agent_id` で絞らない
- Context Scout は追加しない
- Goal に記事 RAG を追加しない

## 検証

- independent / bridge / distant だけ記事が渡る
- deepen では記事が渡らない
- `web_list` を呼ばない
- 他 bot が参照した記事も選べる
- 記事の要約ではなく関心が focus になる
- 同じ記事を種として再利用しない
- 記事0件・RAG失敗でも Concern 作成が継続する
