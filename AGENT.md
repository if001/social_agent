# AGENT
## 概要
パーソナルエージェントを単なる「ユーザーの依頼を効率よく処理するAssistant」ではなく、ユーザーとは別の価値傾向・感情・動機・意思を持ち、経験によって個体化していく一個体として扱う。
目標は、便利さや従順さを最大化することではない。


# AGENTS.md

このリポジトリは、一次ドキュメントを起点に、ドキュメント → 計画 → Issue → 実装の順で開発する。
エージェントは、以下のディレクトリ構成と規則に従って文書を読み書きする。

## ディレクトリ構成

```
docs/
  D1/                 プロジェクト概要（discovery-interview）
  D2/                 要件、設計、詳細設計、用語集、計画（document-interview、documentation-planning、implementation-planning）
    design/           設計
    detailed-design/  詳細設計
  work/               作業中の記録（エージェントが作業中に作るもの）
    analyze/          spec-analyze のレポート
    reviews/          コードレビューの結果
    test-runs/        テスト実行後のメモ、カバレッジ
    checklists/       作業用のチェックリスト
    planning/         grill-me-with-goal の goal-state など、対話中の作業状態
    design/           UI のセルフチェックの記録（ラウンドごとの review.md）
    notes/            上のどれにも当たらないメモ
issues/               Issue（1ファイル1件）
```

| 場所 | 位置づけ | 主なファイル | ID |
|---|---|---|---|
| `docs/D1/` | 正（最上位） | `PROJECT_OVERVIEW.md` | `OV-NN` |
| `docs/D2/` | 正 | `AGENT_MOTIVATION_MODEL.md`、`AGENT_EVENT_AND_EXPERIENCE_OVERVIEW.md`、`REQUIREMENTS.md`、`ARCHITECTURE.md`、`TEST_STRATEGY.md`、`DEBUG_UI.md`、`DOCUMENTATION_PLAN.md`、`GLOSSARY.md`、`UI_GUIDELINES.md`、`IMPLEMENTATION_PLAN.md` | `FR` / `NFR` / `AC` / `UI` / `ADR` / `W` |
| `docs/D2/design/` | 正 | 領域ごとの設計 | `D-NN` |
| `docs/D2/detailed-design/` | 正 | 領域ごとの詳細設計 | `DD-NN` |
| `docs/work/` | 記録（正ではない） | `YYYY-MM-DD-<内容>.md` | 参照のみ |
| `issues/` | 作業の単位 | `NNN-<内容>.md` | フロントマターで参照 |

## 規則

### 一次ドキュメント（docs/D1/）

- ユーザーの明示的な承認なしに変更しない。
- 下流で一次ドキュメントと矛盾する決定をした場合や、一次ドキュメントの未決事項を決めた場合は、変更案を提示して承認を求める。

### 正の文書（docs/D1/、docs/D2/）

- 実装とテストは、`docs/D1/PROJECT_OVERVIEW.md`、`docs/D2/AGENT_MOTIVATION_MODEL.md`、`docs/D2/REQUIREMENTS.md`、`docs/D2/ARCHITECTURE.md`、`docs/D2/TEST_STRATEGY.md`、`docs/D2/design/`、`docs/D2/detailed-design/` を根拠にする。`docs/work/` の内容を根拠にしない。
- 内容を変えるときは、変更用の Issue を作り、その中で更新する。
- ID は `document-interview/references/ID-Rules.md`（スキルのディレクトリ）に従って振り、参照する。C-IDはIssue 411でOV-IDとD-IDへ移行済みであり、C-IDを再利用しない。

### 書き方と用語

- `docs/D1/` と `docs/D2/` は、`document-interview/references/Writing-Rules.md` に従って短く書く（1要件1文、1文80字以内、表と箇条書きを基本にする）。
- 文書とコードの用語は `docs/D2/GLOSSARY.md` に合わせる。新しい用語は先に用語集に追加する。
- 文書を更新したら、下のコマンド欄の「文書の検査」を実行し、違反を0件にする。

### 作業中の記録（docs/work/）

- エージェントが作業中に作る文書は、すべて `docs/work/` の決められたサブディレクトリに置く。`docs/` の直下や、リポジトリの他の場所に新しいディレクトリを作らない。
- 当てはまるサブディレクトリがない場合は `notes/` に置く。新しいサブディレクトリが必要な場合は、先に本ファイルの構成に追記してから作る。
- ファイル名は `YYYY-MM-DD-<内容>.md` とする（`design/` は `rounds/NN/review.md`）。
- 記録の中で見つかった、正の文書や実装に影響する事項（レビューの指摘、未検証のリスクなど）は、記録に残すだけで終えず、Issue にするか、該当する正の文書に反映する。
- 古くなった記録は、ユーザーの判断で削除してよい。

### Issue（issues/）

- 作成は skill `create-local-issue`（計画からは `issue-planning`）、実装は skill `implement-issue` で行う。書式は `create-local-issue/references/issue-template.md`。
- フロントマターに `created_at`、`status`（created / doing / done / stop）、`type`、`plan`、`requirements`、`requires`（agent / human）を書く。
- `requires: human` の Issue は、人の作業が終わるまで `done` にしない。
- 既存の文書や実装を変える場合は、変更 Issue（`type: change`）として差分・影響範囲・上流への反映を書く。上流への反映が終わるまで `done` にしない。
- Issue ごとにブランチ（`issue/NNN-<内容>`）を切って実装する。

## 確認のタイミング

| タイミング | 実行するもの |
|---|---|
| `docs/D2/` の設計文書がそろったとき | `spec-analyze docs` |
| 計画と Issue を作ったとき | `spec-analyze issues` |
| 実装が一通り終わったとき | `spec-analyze impl` |
| 変更の Issue が完了したとき | `spec-analyze change` |

ID の機械検査だけを行う場合：

```
python3 <スキルのディレクトリ>/spec-analyze/scripts/trace_check.py --root .
```


## コマンド
pnpm コマンドを主に追加います。

DBのマイグレーションは、drizzle kitを使って管理してます。
pnpm run db:generate
pnpm run db:migrate


botの起動
```
pnpm bot:start --env-file .env.ao
```

agentの状態を確認するためのdebug ui
```
pnpm debug:ui --env-file .env.ao
```


ユーザーがURLを投稿し、内容要約するbotも存在します。
以下で起動します。

``` shell
pnpm page-ingest:start --env-file .env.page-ingest
```

## テストDB
実DBを使ったテストでは以下のDBが使えます。
基本的にテストごとにcleanな状態で終了し、次のテストではcleanな状態から始められるようにしてください。

TEST_POSTGRES_URL=postgresql://app_user:app_pw@localhost:5432/appdb_test
TEST_ADMIN_POSTGRES_URL=postgresql://admin:admin@localhost:5432/appdb_test

## 修正時の方針
修正の単位でbranchを作成、修正終了後にmain branchにmergeする。
mergeはnon fast-forwardとする。

## 制限
.env.sampleは参照可能です。.env.* は参照しないでください。
.evn.aoなどを読み込みDBに接続するのは許可します。readは許可しますが、writeする場合はユーザーに許可を取ること。

DBのマイグレーションは、drizzle kitを使って管理してます。
pnpm run db:generate
pnpm run db:migrate

sqlを直接書くことは禁止します。

## 文章の書き方
会話での回答やドキュメントなど、日本語の文章を生成するときは次のルールに従う。

- ユーザーが意思を持って行うことは能動態、システムが自動で行うことは受動態で書く
  - 例: 「利用者が金額を確定する」「確定すると、差分が記録される」
- 体言止めは箇条書き以外で使わない
- 比喩的なビジネス表現を使わず、具体的に書く。何が重要なのか、何を変更するのかが明確に分かる表現にする
  - 使わない言葉: 「本丸」「肝」「目玉」「柱」
- 一般的な業務文書で常用しない言葉は使わず、簡潔な言葉で書く
  - 使わない言葉（かっこ内は言い換えの例）:
    - 「正本」（元になるデータ、基準になるファイル）
    - 「導出」（計算する、求める、〜をもとに作る）
    - 「表出」（見つかる、表に出る）
    - 「退行」（デグレ、以前動いていた機能が動かなくなる）
    - 「帰結」（結果）
    - 「所与」（決まっている、前提の）
    - 「毀損」（損なう、下げる）
- 意味を推測させる表現は使わない
  - 抽象的な言葉で済ませず、何を、どうするのかを書く。抽象的な言葉の例: 「適切に」「効果的に」「様々な」「柔軟に」「しっかり」
  - 例: 「適切に設定する」ではなく「タイムアウトを30秒に設定する」と書く
  - 「重要です」と書くときは、何が起きるから重要なのかも書く
- 意味が変わらない範囲で、語数がなるべく少なくなるように書く。ただし、主語や条件など意味に必要な語は省かない
  - 「〜することができます」は「〜できます」と書く
  - 「確認を行う」は「確認する」のように、「〜を行う」を動詞にして書く
  - 「〜において」は「〜で」、「〜に関して」は「〜について」と書く
  - 「〜ということ」「〜という形で」のように、なくても意味が変わらない言葉は削る
- 同じ内容を何度も書かない。同じ内容を書くのは、本文と要点のまとめの2回までにする
  - 書き出しで、質問や依頼の内容を言い直さない
  - 本文が短いときは、要点のまとめを書かない
  - 会話の前の回答や、文書の前の章で書いた内容はくり返さず、「前の回答で挙げた〜」のように参照する
- 引用する原文（仕様書など）にこれらのルールに合わない表現があるときも、原文を書き換えずにそのまま引用する
