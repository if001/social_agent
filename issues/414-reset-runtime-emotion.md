---
created_at: 2026-12-23
status: done
type: change
plan: []
requirements: []
requires: agent
---

# 414 runtime:resetでEmotionEpisodeも削除する

## Background

`pnpm run runtime:reset`はD1/D2の実行データを初期化するが、`emotion_episodes`を削除対象に含めていない。Eventを削除しても、`emotion_episodes`はAgentとの外部キーだけで残り、Agentの初期Selfを再作成しても前の感情履歴が残る。

Web Archiveはリセット対象外として保持する。EmotionEpisodeはAgentの現在の感情状態であり、リセット対象に含める。

## Dependencies

なし。

## Scope

- `resetRuntime`の削除対象に`emotionEpisodes`を追加する。
- `emotionEpisodes`をEventより先に削除する。
- Integration testで、リセット前に作成した`emotion_episodes`がリセット後に残らないことを確認する。
- 既存のWeb Archiveの保持とQueue rootのアーカイブを維持する。

## Out of scope

- Web Archive（`web_resources`、`web_snapshots`、`WEB_ARCHIVE_ROOT`）の削除。
- `agents`、`agent_families`、`agent_states`、`agent_lock_keys`の削除。
- `person_model_aspect_histories`の既存履歴の削除可否の変更。
- 画面、UI、設定の追加。

## 差分

`emotion_episodes`をruntime resetの削除対象に追加する。

## 影響範囲

検索した語：`resetRuntime`、`emotionEpisodes`、`emotion_episodes`

| 場所 | 内容 | 対応 |
|---|---|---|
| `src/operations/reset-runtime.ts` | 削除対象のtable list | `emotionEpisodes`を追加する |
| `tests/integration/reset-runtime.test.ts` | resetのIntegration test | EmotionEpisodeが残らないことを確認する |

## 上流への反映

| 文書 | 反映内容 | 状態 |
|---|---|---|
| `docs/D2/REQUIREMENTS.md` | 既存のreset要件はない。今回の変更は実装上の修正として扱う | 不要 |
| `docs/D2/ARCHITECTURE.md` | 変更なし | 不要 |

## Implementation notes

- `emotion_episodes`は`events.cause_event_id`へ`ON DELETE SET NULL`で参照し、`agent_id`は`agents.id`へ`ON DELETE CASCADE`で参照する。Agentを削除しないresetでは、Eventを削除してもEmotionEpisodeが残る。明示的に削除する。
- Web Archiveとファイルシステムのファイルルートはreset対象外である。
- 調査で確認した、reset後も残るデータはIssueの実装メモと完了報告に記録する。

## Acceptance criteria

- [x] AC-414-1: reset前の`emotion_episodes`がreset後0件になる。
- [x] AC-414-2: reset後も`web_resources`と`web_snapshots`は保持される。
- [x] AC-414-3: 既存のreset Integration testが通る。
- [x] AC-414-4: reset対象外のデータを、完了報告で一覧として示す。

## Tests

- `tests/integration/reset-runtime.test.ts`でEmotionEpisodeとWeb Archiveを確認する。
- `pnpm test:integration`を実行する。
- 型検査を実行する。


## 実装メモ

- `emotionEpisodes`を`events`より前の削除対象に追加した。
- Integration testで`emotion_episodes`が0件になることと、Web Archiveの保持を確認した。
- 型検査、reset-runtimeのIntegration test、Integration test全体（19ファイル、147件）が成功した。
- 独立レビューは実行していない。差分の自己確認を`docs/work/reviews/2026-12-23-issue-414.md`に記録した。

## 調査: reset後も残るデータ

テストDBでreset後に非0件だったtableは次のとおり。

- 保持する設定・識別: `agents`、`agent_families`、`agent_lock_keys`
- 初期Selfから再構築: `agent_states`、`person_models`、`person_model_aspects`、`autonomous_schedules`
- Web Archive: `web_resources`、`web_snapshots`
- 履歴: `person_model_aspect_histories`（selfの履歴）

`person_model_aspect_histories`はselfのperson modelに紐づく履歴で、reset時に削除されない。reset処理は自己aspectの旧状態をremoveとして履歴に追加するため、resetごとに履歴が増える。self aspectと履歴を完全に初期化するかどうかは、このIssueでは扱っていない。

ファイルシステムでは、`WEB_ARCHIVE_ROOT`と`FILE_READ_ROOTS` / `FILE_WRITE_ROOTS`を保持し、`QUEUE_ROOT`を`*.before-reset-*`へ移動する。Queueは削除されるのではなく、別のディレクトリへ移動する。
