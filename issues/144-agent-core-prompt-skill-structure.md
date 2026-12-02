---
created_at: 2026-12-02
status: done
type: change
plan: []
requirements: [FR-94, NFR-10]
requires: agent
dependencies: [143]
---

# 144 Agent Core の prompt / skill の重複・矛盾・長さ指示を整理する

元計画：なし（2026-12-02 の出力品質レビュー）

## Background

直近50件の Bot 発話は平均295文字、7文、1文43文字で、2行のチャットとしては長い。
DB の Conversation Goal も長いが、Goal 以外に次の構造的問題がある。

- `agentCoreSystemPrompt` が67行・多数の箇条書きで、判断入力・Feeling・Action・
  会話・配送・禁止事項が一つの prompt に混在している
- `skills/idle/SKILL.md` と `skills/social-message/SKILL.md` に、
  system prompt と重複する指示が多い
- `deep-agent-prompt.ts` の「通常会話は1〜3文」が
  **「ユーザーへ返すcontent」節**にあり、peer / channel への発話に適用されにくい
- `social-message` は具体的な問い・事実・反論・約束を求めるが、長さの上限がない
- `idle` は「必ずrespond」「調査報告を既定形にしない」を持つが、
  peer 会話の報告形式や2行目標との関係が整理されていない
- Prompt 内の `質問は最大1件`、`未返信を責めない`、`Commitment`、
  `調査報告を既定形にしない` などが skill と重複している
- 出力の後処理補正は最終手段とし、まず prompt / skill の構造を直す

## Dependencies

- #143（Goal 短縮後の本文長を扱う）

## Scope

### 1. prompt の重複排除

`agentCoreSystemPrompt` から、event skill が正本として扱う詳細を減らす。

- 質問最大1件
- 未返信を責めない
- 一般的な対人配慮
- Commitment / Scheduled Task の詳細
- 調査報告を既定形にしない

これらは `social-message` / `idle` など event skill に寄せる。
system prompt には、全 Event に共通する判断原則だけを残す。

### 2. 長さ指示の配置修正

- 「通常会話は1〜3文」を **外部発話全体** に適用する
- ユーザー / peer / channel の区別なく、既定は **2文・120文字以内**
- 例外は次の場合だけ
  - 明示的に説明・比較・手順・調査結果を求められた
  - 長文レポートがその Event の目的である
- 例外でも、最初の2文で結論を言う
- 質問は最大1件
- 直前発話の要約・同意・礼儀だけの前置きを置かない
- 専門用語・私的略語は初出で短く言い換える
- 「それ」「あれ」「その件」の指示対象を曖昧にしない
- 1文が長くなったら分割する

### 3. prompt の構造整理

- 見出しを「共通原則」「Event別」「出力形式」に分ける
- 重要度の低い例外を先頭に置かない
- 同じ制約を一箇所だけに置く
- 長い skill は system prompt へコピーしない

### 4. skill の整理

- `social-message`: 長さ・1論点・要約しない・私的略語の言い換えを追加
- `idle`: peer Conversation の再開時も同じ長さ目標を使う
- 報告形式は明示依頼時だけにする

## Out of scope

- Agent Core 出力の後処理補正
- Goal schema の変更（#143）
- Conversation の DB 正規化（#142）
- 新しい出力評価モデルの追加

## Implementation notes

- 出力の後処理は実装しない。
- prompt の長さ目標は「2文・120文字」を既定にし、例外を明示する。
- 既存 test の prompt phrase assertion を更新する。
- `AgentContent.max(6_000)` は説明・レポート用に残す。
- 2行目標を hard validation にしない。内容を壊すため、prompt / skill の優先順位で直す。
- 変更後に直近出力を再評価し、平均文字数・文数・1文長を比較する。

## 実装メモ（実装中）

- 外部発話の既定を2文・120文字に変更した。
- 長文例外を明示依頼・レポート目的に限定した。
- `social-message` / `idle` に同じ長さ規則を追加した。
- `AgentContent` と harness の content description に長さ契約を追加した。
- system prompt から、idle/social skill と重複する未返信・自律的な脱線の指示を削除した。
- 私的略語の言い換え、指示語の明確化、長文分割を追加した。
- 後処理補正は追加していない。
- `scripts/measure-output-style.ts` と `pnpm run output:measure` を追加した。
- baseline（変更前50件）: 平均295文字、7文、1文43文字、120文字超50/50。
- 中間計測（4件）: 平均111文字、最大128、120文字超1/4、平均4文。文字数は改善したが文数は未達。
- 「2文以内」と「1文が長くなったら分割」の衝突を修正し、分割せず内容を削る／句点最大2つに変更した。
- 未完了: 再修正後の bot 起動後に `pnpm run output:measure 50 --since <デプロイ時刻>` で再計測する（AC-144-8）。
- 2026-12-02 02:27 JST 時点の最新 bot 発話は `2026-12-01T14:05:38Z` で、変更後の発話はまだない。

## 実装メモ（追加）

- レビュー記録: `docs/work/reviews/2026-12-02-issue-144.md`。
- 実出力の再計測は、次回 bot 起動後に50件を対象に行う。
- 変更前 baseline: 平均295文字 / 7文 / 1文43文字。

## 完了メモ

- ユーザー判断で、実出力の追加観測を待たずにクローズする。
- 変更後4件の計測は記録済み（平均111文字、最大128、120文字超1/4、平均4文）。
- 文字数は改善、文数は追加観測項目として残す。
- 「2文以内」と「1文が長くなったら分割」の衝突は修正済み。
- 後処理補正は実装していない。
- レビュー: `docs/work/reviews/2026-12-02-issue-144.md`。

## Acceptance criteria

- [x] AC-144-1: system prompt と skill の重複指示が整理され、正本が一箇所になる。
- [x] AC-144-2: 2文・120文字の既定長が全外部発話に適用される。
- [x] AC-144-3: 長文の例外条件が明示される。
- [x] AC-144-4: peer / idle 再開でも同じ長さ目標が適用される。
- [x] AC-144-5: 私的略語・曖昧な指示語・長文の分割指示が追加される。
- [x] AC-144-6: 後処理補正を実装していない。
- [x] AC-144-7: prompt phrase test と関連 skill test が通る。
- [x] AC-144-8: 変更後の出力平均が 計測可能な形で記録される。

## Tests

- FR-94: system prompt に2文・120文字の既定と例外条件があることを確認する。
- FR-94: social-message / idle skill が同じ長さ目標を持つことを確認する。
- FR-94: 重複していた制約が system prompt から削除され、skill に残ることを確認する。
- FR-94: idle 再開時の prompt に長さ目標が含まれることを確認する。
- FR-94: 出力の後処理補正が追加されていないことを確認する。
