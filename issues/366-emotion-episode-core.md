---
created_at: 2026-12-19
status: done
type: change
plan: []
requirements: [FR-9]
requires: agent
---

# 366 対象付き感情エピソードと残響の保存・更新基盤

起点: [感情の概念整理](../docs/work/notes/2026-12-19-emotion-concept.md)

## Background

現行の`Feeling`は対象を持たず、`Mood`は感情ラベルごとの単一ベクトルである。そのため、同じ人物への怒りと別の人物への怒りを分けられず、対象の解消後に残る残響も表現できない。感情を、対象・原因・発生源・強度・状態を持つEmotionEpisodeとして保存し、対象解消後は残響へ移す。

既存のMood、Feeling、AffectDynamicsは最終的に削除する。このIssueでは新しい構造と更新処理を追加し、既存処理は次のIssueで置き換える。

## Dependencies

なし。

## Scope

- 感情ラベル、発生源、対象、感情評価、解消、EmotionEpisodeのDomain schemaを追加する。
- `emotion_episodes` tableを追加する。
- Eventごとの減衰、追加、解消、残響への移行、残響の減衰を行う純粋な更新処理を追加する。
- Event減衰と感情ごとの時間プロファイルを定義する。
- 対象・原因・発生源・残響をAgent向けのID-free viewへ変換する。
- unit testを追加する。

## Out of scope

- Agent Core、Desire Selector、Runtimeへの組み込み。
- 既存Mood / Feeling / AffectDynamicsの削除。
- Debug UIとToolの変更。
- 既存データの移行。

## Implementation notes

- 既存のMood/FeelingはこのIssueでは残す。次のIssueで参照をなくしてから削除する。
- 保存強度は0〜100、モデル出力の1〜5は20倍して保存する。
- 対象のない残響は`status=residual`のEpisodeとして保持する。
- 対象解消時は元の対象付きEpisodeをresidualへ移し、強度に感情ごとの残響率を掛ける。
- 発生源は`external`、`stimulation`、`self`、`relationship`のいずれか、またはその組み合わせとする。
- 感情ラベルは概念整理に沿って18種とする。`vigilance`は感情ではなく注意状態として扱い、`fear`と`anxiety`を分ける。

## Acceptance criteria

- [x] AC-1: 複数の対象付き感情Episodeを同時に保存できる。
- [x] AC-2: 同じ感情でも対象・原因の異なるEpisodeを分けられる。
- [x] AC-3: 対象解消時にdirected強度が下がり、残響が残る。
- [x] AC-4: 残響はEvent単位で減衰する。
- [x] AC-5: 対象・原因・発生源をID-free viewへ変換できる。
- [x] AC-6: migrationがdrizzle-kit generateで作られている。

## Tests

- FR-9: EmotionEpisodeの作成、同時存在、減衰、解消、残響のunit test。
- FR-9: 感情ごとの時間プロファイルと残響率のunit test。


## 実装メモ

- 18種の感情ラベル、4種の発生源、7種の対象種別、3種の状態を追加した。
- 対象付きEpisode、対象解消後の残響、Event単位の減衰、感情ごとの半減期と残響率を実装した。
- `emotion_episodes` tableとrepositoryを追加した。
- migration 0094はdrizzle-kit generateで作成し、test DBへ適用した。
- 既存のMood/Feelingはまだ残している。Issue 367で置き換えて削除する。
- 新しいengineのunit test 6件が成功した。
