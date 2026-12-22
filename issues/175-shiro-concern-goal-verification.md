---
created_at: 2026-12-04
status: done
type: change
plan: []
requirements: [FR-26, FR-28, FR-90, FR-94]
requires: human
---

# 175 shiro データで Concern 全経路と Goal 作成を検証する

元計画：なし（`docs/work/notes/2026-12-04-concern-goal-context.md`、Issue 172）

## Background

Issue 173 / 174 で Concern / Goal の入力を具体化した後、
実際の shiro データで生成結果を確認する必要がある。

この Issue の結果を見て、Context Scout を追加するか、
Concern 作成を軽量 Agent にするかを判断する。

## Dependencies

- Issue 173
- Issue 174

## Scope

- shiro のデータを使い、Concern 作成を一通り実行する
  - independent
  - deepen
  - bridge
  - distant
  - concern-formation
  - concern-due
  - post-event
  - reflection
- shiro の実際の投稿を使い、Goal を作成する
  - human direct
  - peer observed / direct
  - 新規 root
- 生成結果を次で評価する
  - 具体対象があるか
  - 入力根拠に対応しているか
  - 抽象語だけになっていないか
  - 既存 Concern / Goal の言い換えになっていないか
  - 80文字・1文・1目的
- 結果を `docs/work/notes/` に記録する
- Context Scout / 軽量 Agent の要否を判断する

## Out of scope

- Context Scout の実装
- Concern 作成の軽量 Agent 化
- 本番データの一括変更

## Implementation notes

- 既定は read-only の context 取得 + dry-run 生成
- Concern を実際に作成する場合は、人による本番書込みの承認を必要とする
- 既存 active Concern を置き換えない
- 生成結果には入力・policy・mode・focus / goal を残す
- 抽象度の判断は語彙だけでなく、具体対象・根拠・検証可能性で行う

## 実装メモ（完了）

- shiro の本番 DB を read-only で使い、Concern 6経路・Goal 3ケースを生成した。
- 本番書込みは行っていない。
- Context Scout / 軽量 Agent は現時点では追加しない。
- 詳細: `docs/work/notes/2026-12-04-shiro-context-verification.md`
- レビュー: `docs/work/reviews/2026-12-04-issue-175.md`

## Acceptance criteria

- [x] AC-175-1: shiro の全 Concern 経路を実行・記録する。
- [x] AC-175-2: shiro の human / peer / 新規 root Goal を実行・記録する。
- [x] AC-175-3: 具体性・根拠・重複を評価する。
- [x] AC-175-4: Context Scout / 軽量 Agent の要否を結論づける。
- [x] AC-175-5: 本番書込みは人の承認後にだけ行う。

## Tests

- FR-26: 全 Concern policy の生成結果を確認する。
- FR-28: 具体候補を含む bridge / distant を確認する。
- FR-90: human / peer Goal を確認する。
- FR-94: 新規 root Goal の recentInteractions と具体性を確認する。
