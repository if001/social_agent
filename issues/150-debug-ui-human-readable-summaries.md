---
created_at: 2026-12-02
status: done
type: fix
plan: []
requirements: [NFR-12]
requires: agent
---

# 150 Debug UI の各ステップを JSON ではなく人間向け表示にする

元計画：なし（2026-12-02 の Debug UI レビュー）

## Background

Event 詳細や State の summary が `pre(JSON.stringify(...))` のままで、
何を確認すべきかが読み取りにくかった。
raw JSON は「詳細を表示」にだけ残す必要がある。

## Scope

- Event 詳細の各ステップを HTML summary に変更
  - 1-1 Event の役割
  - 1-2 発火した Event
  - 2-1 Observation Gate
  - 2-2 Conversation Goal Composer
  - 2-3 Idle Conversation Gate
  - 2-4 判断入力
  - 3-1 Tool
  - 3-2 評価・Desire・Action
  - 3-3 Commit
  - 4-1 ConcernLifecycle
  - 4-2 Experience Integration
  - 4-3 配送
  - 4-4 派生 Event
  - 4-5 予測 / G3
  - 4-6 Scheduled Task
- Timeline / Conversations / State の summary も HTML 化
- raw JSON は `details` の「詳細を表示」に限定

## Implementation notes

- `hpanel`, `kv`, `chip`, `empty` helper を追加。
- Mood は変化した感情だけ chip 表示。
- Concern は focus / status を表示。
- Experience Integration は status / progressed / Memory 件数 / Relationship 変更数を表示。
- State は identity / disposition / Self Story / Mood / Concern / Relationship / Reflection を表示。

## Acceptance criteria

- [x] AC-150-1: Event の main summary に raw JSON を出さない。
- [x] AC-150-2: Event の各ステップに人間向けの要約がある。
- [x] AC-150-3: raw JSON は details にだけ残る。
- [x] AC-150-4: State / Conversations の summary も HTML 化される。
- [x] AC-150-5: test / tsc / lint が通る。

## Tests

- NFR-12: Event 詳細の各ステップの summary。
- NFR-12: raw JSON が details 内だけ。
- NFR-12: State / Conversations の表示。
