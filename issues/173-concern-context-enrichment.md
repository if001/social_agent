---
created_at: 2026-12-04
status: done
type: change
plan: []
requirements: [FR-26, FR-28]
requires: agent
---

# 173 Concern 作成の context を具体化する

元計画：なし（`docs/work/notes/2026-12-04-concern-goal-context.md`、Issue 172）

## Background

Concern 作成が、現在の会話のメタ手続きに閉じた長い focus になりやすい。

- `parent` は focus / motiveKinds だけ
- 親の根拠Memory、Activity、失敗、未解決点、closeReason がない
- `formationMemories` を create に渡していない
- Web記事は直接入力にない
- `explorationCandidates` はラベルだけ

## Dependencies

- Issue 172

## Scope

- `formationMemories` を Concern 作成入力へ渡す
  - 二重取得を避ける
  - 取得元と鮮度を保持する
- 親 Concern の文脈を追加
  - closeReason
  - 最近の Activity
  - 根拠Memory
  - 失敗した方法
  - 未解決の下位問い
- `explorationCandidates` を具体化
  - 名前
  - 説明
  - 関連する事実
  - 出典
- deepen / bridge / distant / concern-formation に限り、
  Runtime が決定的に Web / Memory / Background を取得する
  - Web snippet は最大2〜3件
  - 対象名、出典、日付、要点1〜2文
- prompt / skill に具体性制約を追加
  - 入力の具体物を最低1つ使う
  - 対象と問い/条件を含める
  - 抽象語だけの focus を reject / repair
- Context Scout は追加しない

## Out of scope

- Goal Composer
- Context Scout / 軽量 Agent
- 本番 Concern の一括削除・再作成
- web_page 全文の保存

## Implementation notes

- 既存の `CreateConcernInput` / `ConcernCreationContext` を拡張する
- Web取得は Runtime が行い、LLM に tool 選択させない
- 取得できない場合は現在の context で生成する
- 既存 Concern の履歴は削除しない

## 実装メモ（進行中）

- `formationMemories` を `CreateConcernInput.contextMemories` として create に渡す経路を追加した。
- 親 Concern の Activity / evidence Memory / closeReason を `parentDetails` として入力へ追加した。
- 残り: explorationCandidates の具体化、Web snippet、具体性 validation。
- レビュー: 未完了のため未実施。

## 実装メモ（完了）

- formationMemories と親 Concern の文脈を create 入力へ追加した。
- 候補の具体情報と Web snippet の入力口を追加した。
- 抽象語だけの focus を schema で拒否する。
- Context Scout は追加していない。
- レビュー: `docs/work/reviews/2026-12-04-issue-173.md`。
- 追加修正: `explorationCandidateDetails` がサンプリング後ではなくカタログ先頭8件を参照していたため、サンプリング結果を使うよう修正した。

## Acceptance criteria

- [x] AC-173-1: formationMemories が Concern 作成に使われる。
- [x] AC-173-2: 親の根拠Memory・Activity・closeReason が入力に入る。
- [x] AC-173-3: bridge / distant の候補に具体対象と説明が入る。
- [x] AC-173-4: deepen / bridge / distant / formation で Web snippet を最大3件注入できる。
- [x] AC-173-5: 抽象語だけの focus を検出する。
- [x] AC-173-6: Context Scout を追加していない。

## Tests

- FR-26: formationMemories が create 入力に含まれる。
- FR-26: 親の根拠・Activity・closeReason が入力に含まれる。
- FR-28: bridge / distant の候補が具体対象を持つ。
- FR-26: Web snippet の件数・出典・文字数が上限内。
- FR-26: 具体物がない場合に repair / reject する。
