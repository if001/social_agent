---
created_at: 2026-12-05
status: done
type: feature
plan: []
requirements: [FR-90, FR-91, FR-94]
requires: agent
---

# 177 第三者会話の宛先 context を Agent Core / Goal へ渡す

元計画：なし（2026-12-04 の会話設計）

## Background

botA と user の会話中に botB が botA へ話しかけると、
botB は botA の user 向け発話を自分宛てと誤解していた。

原因:

- inbound の `addressing` は「今回の受信が自分宛か」だけ
- botA の通常メッセージが誰宛かがない
- `referencedMessageId` は transport audit のみ
- Goal / Agent Core に親発話の宛先がない

## Scope

- Discord inbound に参照メッセージの作者・mention を追加
- `addressedTo` と `replyTo` の semantic view を追加
- Agent Core / Observation Gate / Goal Composer へ渡す
- ID はモデルへ渡さず、名前と semantic のみ
- social-message skill を更新

## Out of scope

- user と botA の会話履歴の全体
- 3者以上の長期履歴
- 宛先の翻訳・多言語化
- 過去メッセージの再解釈

## Acceptance criteria

- [x] AC-177-1: 通常メッセージの `addressedTo` がモデルへ渡る。
- [x] AC-177-2: reply の `replyTo.speakerName` / `addressedTo` が渡る。
- [x] AC-177-3: Discord ID / message ID はモデルへ渡らない。
- [x] AC-177-4: 3段階の会話で各ターンの宛先が分かる。
- [x] AC-177-5: Goal Composer と social-message skill が宛先を使う。

## Tests

- FR-90: botA の通常メッセージが `addressedTo=user` になる。
- FR-90: botB の reply が `addressedTo=self` と `replyTo` を持つ。
- FR-94: Goal payload に `addressedTo` / `replyTo` が入る。
- FR-77: モデル view に Discord ID / message ID が含まれない。
