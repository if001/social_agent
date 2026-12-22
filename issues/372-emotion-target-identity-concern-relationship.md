---
created_at: 2026-12-20
status: done
type: feature
plan: []
requirements: [FR-9, FR-43]
requires: agent
---

# 372 EmotionEpisodeの対象IDをConcern・Relationshipへ接続する

起点: [動機・感情・社会性・substrateのモデル](../docs/work/notes/2026-12-19-motivation-emotion-sociality-model.md)

## Background

設計では、EmotionEpisodeの対象を既存のIDへ解決できる場合はcanonical IDを優先し、解消の照合でもIDを優先する。現在は`self`と`event`にだけtargetIdが付き、`subject`、`concern`、`activity`などは自然言語labelだけで扱う。そのため、同じ相手やConcernを対象にしたEpisodeが同一対象として解決されず、Concern終了やRelationship更新と感情の解消を接続できない。

## Dependencies

- [369](369-emotion-episode-update-and-agent-core-input.md)

## Scope

- EmotionEpisodeのtargetIdをsubject、concern、activity、future、situationへ拡張する。
- RuntimeがEventと会話から解決できる対象へcanonical IDを付け、解決できない場合だけlabelを残す。
- 解消の照合をID優先にし、IDがない場合だけlabelとcauseLabelを使う。
- Concernの終了時に、そのConcernを対象にしたactive Episodeを解消できる経路を追加する。
- RelationshipのsubjectIdと感情のsubject targetを対応付ける。
- 既存データのtarget ID移行、または旧label照合の扱いを決める。

## Out of scope

- 新しい感情ラベルの追加。
- AttentionCandidateのscore計算。
- ユーザーによるRelationshipの手動編集。

## Implementation notes

- 新しい保存tableは作らず、既存の`emotion_episodes.targetId`と`CanonicalSubjectResolver`を使う。
- `targetId`を推測して作らない。解決できない場合はlabelを残し、解消もlabelで行う。
- Concern lifecycleのclose結果と、そのConcernを対象にしたEpisodeの解消を同じtransactionまたは決定的な後続処理で接続する。
- 既存EpisodeのtargetIdがない場合、labelが一致してもIDへ自動変換しない。必要なら明示的な移行scriptを作る。
- IDをモデルへ返さず、Agent向けviewは従来どおりID-freeに保つ。

## Acceptance criteria

- [x] AC-1: subject、concern、activityなどの対象が解決可能な場合、EpisodeにtargetIdが付く。
- [x] AC-2: 解消はIDを優先し、IDがない場合だけlabelを使う。
- [x] AC-3: Concern終了時に、そのConcernを対象にしたactive Episodeを解消できる。
- [x] AC-4: RelationshipのsubjectIdと感情のsubject targetが同じ対象として解決できる。
- [x] AC-5: Agent向けviewにIDが漏れない。

## Tests

- FR-9: subject、concern、activityのtargetId解決と解消。
- FR-9: labelしかないEpisodeの解消。
- FR-43: Concern終了とRelationship subjectを使った感情の解消。

## 実装メモ

- `resolveEmotionTargetId`を追加し、self、event、現在のEventのsubject、active Concernをcanonical IDへ解決する。subjectは現在のEventまたはconversationのlabelと照合できた場合だけIDを付ける。
- activity、future、situationは対応する永続IDがないため、targetIdを付けずlabelを使う。
- `applyEmotionEvent`へ対象ID解決関数を渡し、新規EpisodeにtargetIdを保存する。
- 解消はtargetIdを優先する。Eventを対象にしたEpisodeは解消側にEvent IDがないためlabelで照合する。
- ConcernLifecycleのcloseと同じtransactionで、そのConcernを対象にしたactive Episodeを、emotionごとのresidualRateでresidualまたはendedにする。targetIdがない旧EpisodeはConcernのfocusとlabelが一致する場合だけ解消する。
- レビュー記録: [2026-12-20-issue-372](../docs/work/reviews/2026-12-20-issue-372.md)
