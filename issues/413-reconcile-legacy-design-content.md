---
created_at: 2026-12-22
status: done
type: change
plan: []
requirements: []
requires: human
---

# 413 設計文書の旧用語とConversation記述を現行要件へ合わせる

## Background

Issue 411でD1の設計文書をD2へ移し、Issue 412で設計メモをD2の設計・詳細設計へ移した。移行した文書には、現在の要件より前の設計で使われていた用語と状態が残っている。

- `docs/D1/PROJECT_OVERVIEW.md`にはConversation Goal / mode、`completed` / `abandoned`、旧resume条件が残る。現在の要件はGoal / modeを持たず、`active` / `inactive`だけを使う。
- `docs/D2/design/`と`docs/D2/detailed-design/`の移行文書には、`Feeling` / `Mood`、`identity` / `disposition` / `selfStory`、旧AgentStateと旧schemaが残る。現在の要件は`EmotionEpisode`と`person_model`を使う。

このIssueは、文書の配置ではなく内容を現在の要件と設計に合わせる。

## Dependencies

- Issue 411（done）
- Issue 412（done）

## Scope

- `docs/D1/PROJECT_OVERVIEW.md`のConversationに関する記述を、`docs/D2/REQUIREMENTS.md`のFR-94、FR-125、FR-126、FR-127とAC-33に合わせる。
- D1からConversation Goal / mode、`completed` / `abandoned`、旧resume条件を除く。
- Issue 412で移したD2の設計・詳細設計文書に残る旧用語、旧schema、旧実装履歴を、現在の要件と設計に合わせる。不要な履歴は作業記録へ分ける。
- 変更後に残る用語とIDの参照を、`docs/D2/GLOSSARY.md`と`ID-Rules.md`に合わせる。
- D1の変更は、変更案を提示してユーザーの承認を得てから行う。

## Out of scope

- 実装コードとテストの変更。
- 既存要件のID変更。
- 新しい設計領域の追加。
- Issue 411と412で完了した文書の移動とIDの付け直し。

## 差分

D1とD2の文書にある旧設計の記述を、現在の要件と設計に合わせる。

## 影響範囲

検索した語：`Conversation Goal`、`completed`、`abandoned`、`Feeling`、`Mood`、`identity`、`disposition`、`selfStory`、`Commitments`

| 場所 | 内容 | 対応 |
|---|---|---|
| `docs/D1/PROJECT_OVERVIEW.md` | OV-06、OV-09、OV-17、OV-21とConversationの節 | 現在の要件に合わせる。ユーザー承認が必要 |
| `docs/D2/design/agent-layers.md` | 旧感情・旧自己の用語 | 現在の設計に合わせる |
| `docs/D2/design/conversation.md` | 旧Conversationの記述 | 現在の設計に合わせる |
| `docs/D2/design/person-knowledge.md` | 旧Mood・Relationshipの記述 | 現在の設計に合わせる |
| `docs/D2/detailed-design/person-knowing.md` | 旧self schemaと移行履歴 | 現在の設計に合わせる |
| `docs/D2/detailed-design/context-coordination.md` | 旧Mood・旧selfの図 | 現在の設計に合わせる |

## 上流への反映

| 文書 | 反映内容 | 状態 |
|---|---|---|
| `docs/D1/PROJECT_OVERVIEW.md` | Conversationの旧記述を現行要件へ合わせる | 反映済み |

## Acceptance criteria

- [x] AC-413-1: D1のConversation記述にConversation Goal / mode、`completed` / `abandoned`、旧resume条件が残らない。
- [x] AC-413-2: D1のConversation記述がFR-94、FR-125、FR-126、FR-127とAC-33に一致する。
- [x] AC-413-3: D2の設計文書に旧`Feeling` / `Mood`、旧`identity` / `disposition` / `selfStory`の現行設計としての記述が残らない。
- [x] AC-413-4: 移行した設計文書の旧schemaと移行履歴は、現在の設計と区別されている。
- [x] AC-413-5: 変更後も相対リンクとIDの参照が壊れていない。

## Tests

- D1とD2の文書を検索し、旧用語と旧状態が残る箇所を確認する。
- 相対リンクを検査する。
- `python3 .agents/skills/spec-analyze/scripts/trace_check.py --root .`を実行する。

## Approval

ユーザーは2026-12-26にIssue 413の実施を指示し、D1の変更を承認した。

## 進捗（2026-12-26）

- D1 ConversationのGoal / mode / completed / abandoned / 旧resume条件を現行要件へ合わせた（Issue 428として完了）。
- D2の設計・詳細設計に残る旧用語・旧schemaの確認と更新は進行中。`docs/D2/design/agent-layers.md`からConversation Goalと旧Self項目の現行記述を除去した。`docs/D2/detailed-design/context-coordination.md`の図・表・確認観点をEmotionEpisode、EmotionAssessment、GoalなしのConversationへ更新した。`docs/D2/design/prediction.md`のFeeling表現を感情評価へ更新し、`docs/D2/detailed-design/person-knowing.md`のDesire Selector入力とAttention説明をEmotionEpisodeへ合わせた。`docs/D2/design/conversation.md`の旧Goal/mode節を履歴として明示し、現行設計と旧実装差分を区別した。`docs/D2/design/person-knowledge.md`のMood/Attention節を旧設計として明示し、現在のDesire Selector入力と結論をEmotionEpisodeへ更新した。

## 実装メモ

- D1はユーザーの2026-12-26の実施指示を承認として反映した。Conversation Goal / mode、`completed` / `abandoned`、旧resume条件を除き、FR-94、FR-125、FR-126、FR-127、AC-33へ合わせた。
- D2は設計・詳細設計の旧Feeling / Moodと旧self schemaを現行のEmotionEpisode / person_modelへ合わせた。旧設計の経緯と移行履歴は「旧設計の記録」「旧schemaからの変更履歴」等で区別した。
- 実装コードとテストは変更していない。
- レビュー記録: `docs/work/reviews/2026-12-26-issue-413.md`
- 分析記録: `docs/work/analyze/2026-12-26-413-change.md`
- 最終検証: `trace_check` ERROR 0 / WARN 0 / INFO 45、相対Markdownリンク5件すべて解決、`git diff --check`成功。
