---
created_at: 2026-12-04
status: done
type: change
plan: []
requirements: [FR-26, FR-28]
requires: agent
---

# 176 保存済み記事を Concern の関心の種として使う

元計画：なし（`docs/work/notes/2026-12-04-concern-goal-context.md`）

## Background

Concern が現在の会話のメタ手続きに閉じやすく、外部の具体対象から
新しい関心を作る経路が弱い。

保存済み記事はすでに `web_snapshots` と既存 RAG にあり、
これを Concern の根拠ではなく「一度見た記事への関心」の種として使う。

- Web 情報で Concern を補強するのではない
- 記事の要約を作るのではない
- 記事の具体的な主張・事実から、自分の問いを作る
- 検索は既存の `WebArchive.search` を使う
- `web_list` / 新規 Web 取得は使わない

## Dependencies

- Issue 172
- Issue 173

## Scope

### 1. SeenArticle 入力

- `webSnippets` を `seenArticle` に置き換える
- `SeenArticle` は title / source / fetchedAt / summary
- 1記事だけ渡す
- snapshot ID は model に渡さない
- `fetched_by_agent_id` では絞らない

### 2. SeenArticleProvider

- application に `SeenArticleProvider` port を追加
- infrastructure に `WebArchiveSeenArticleProvider` を追加
- 既存 `WebArchive.search` を呼ぶだけにする
- 新しい検索・ランキング・SQL は追加しない
- 失敗・0件は `undefined` とし、Concern 生成は継続する

### 3. ConcernLifecycleCreate への集約

```text
loadContext
  → policySelector.select
  → SeenArticleProvider.select
  → generator.generate
  → insertActive
```

- policy selector には記事を渡さない
- article が必要な policy だけ provider を呼ぶ

| policy | 記事 |
|---|---|
| independent | Self / Desire / Memory を query に RAG |
| bridge | parent + 移る先候補を query に RAG |
| distant | ランダムな explorationCandidates を query に RAG |
| deepen | 使わない |

### 4. Prompt

- independent: 記事を出発点に関心を作る。要約しない
- bridge: 親と記事の共有性質を見つけ、記事の領域へ移る
- distant: 記事の具体対象へ離れる
- deepen: 記事を使わない

### 5. 記事 evidence

- `concern_web_evidence` を追加
  - concern_id
  - snapshot_id
  - role = "seed"
  - created_at
- 同じ記事を何度も種にしない
- 他 bot が参照した記事も利用できる
- 記事削除後も由来を監査できるよう、snapshot ID に安易な CASCADE を付けない

### 6. Wiring

- `ConcernLifecycleCreate` に provider を注入
- bot composition で既存 `WebArchive` を再利用
- `web_list` は使わない

## Out of scope

- Context Scout / 軽量 Agent
- Goal への記事 RAG 追加
- 新しい Web 検索サービス
- WebArchive の検索ランキング変更
- `fetched_by_agent_id` による絞り込み
- 本番データの変更

## Implementation notes

- 既存の `WebArchive.search` は pgvector + keyword RAG として再利用する
- `web_snapshots.summary` を `SeenArticle.summary` に使う
- bridge の query 例: `parent.focus + explorationCandidates の先頭2〜3件`
- distant の query はランダムな explorationCandidates から作る
- independent の query は Self / Desire / Memory から作る
- 記事がない場合は記事なしで生成する
- `webSnippets` の既存 test / model input を `seenArticle` に更新する
- migration を追加する

## 実装メモ（完了）

- `SeenArticle` / `SeenArticleProvider` を application に追加した。
- `WebArchiveSeenArticleProvider` は既存 `WebArchive.search` の adapter にした。
- `ConcernLifecycleCreate` が policy 選択後に provider を呼ぶ。
- independent / bridge / distant のみ記事を渡し、deepen では渡さない。
- `concern_web_evidence` と migration `0072_concern_web_evidence.sql` を追加した。
- レビュー: `docs/work/reviews/2026-12-04-issue-176.md`。

## Acceptance criteria

- [x] AC-176-1: independent / bridge / distant で保存済み記事が generator に渡る。
- [x] AC-176-2: deepen では記事が渡らない。
- [x] AC-176-3: 既存 `WebArchive.search` だけを使い、`web_list` を呼ばない。
- [x] AC-176-4: `fetched_by_agent_id` で記事を限定しない。
- [x] AC-176-5: 記事0件・RAG失敗でも Concern 生成が継続する。
- [x] AC-176-6: 記事は summary と1件だけ渡す。
- [x] AC-176-7: 記事を種にした Concern の evidence を保存する。
- [x] AC-176-8: Concern 作成の制御が ConcernLifecycleCreate に集約される。

## Tests

- FR-26: independent で保存済み記事が渡る。
- FR-26: deepen では記事が渡らない。
- FR-28: bridge が候補記事を RAG で選ぶ。
- FR-28: distant がランダム候補を query にする。
- FR-26: RAG 失敗時に記事なしで生成する。
- FR-26: 他 agent が参照した記事も候補になる。
- FR-26: `concern_web_evidence` に seed が記録される。
