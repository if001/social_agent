---
created_at: 2026-12-02
status: done
type: change
plan: []
requirements: [NFR-12]
requires: agent
---

# 146 Debug UI の上部フローと Event 詳細を処理フローに統一する

元計画：なし（2026-12-02 の Debug UI レビュー）

## Background

画面上部に

1. Event
2. 判断入力
3. Tool
4. 選択
5. 変化

の静的なフローがあるが、Event 詳細のカードは

0. Eventの役割
1. 発火した Event
2. 判断入力
3. Tool
4. 評価・Desire・Action
5. State・Concern・Memory
6. Core後処理

となっており、番号も粒度も対応していない。
上部フローは操作・遷移に使われず、単なる古い凡例になっている。

また、カード5・6を細分化したが、大きな処理フローの中での位置づけが見えない。

## Dependencies

- #145（Event 詳細のカード再構成）

## Scope

### 上部フロー

次の5段階に統一し、Event 詳細のセクションと対応させる。

```text
1. Event 発生
2. Agent Core 前処理
3. Agent Core
4. Commit / State 変化
5. Core後処理
```

- 上部フローの各段階をクリックすると、Event 詳細の対応セクションへスクロールする。
- Event 未選択時は何もしない。
- 上部フローは古い「判断入力 / Tool / 選択 / 変化」の凡例を置き換える。

### Event 詳細

各段階を `flowSection` としてまとめ、その中にサブカードを置く。

- 1. Event 発生
  - Eventの役割・Concern経路
  - 発火した Event
- 2. Agent Core 前処理
  - 受信 / Observation Gate
  - Conversation Goal Composer
  - Idle Conversation Gate / Peer Initiation
  - 判断入力（Run開始時の保存断面）
- 3. Agent Core
  - Tool 実行
  - 評価・Desire・Action
- 4. Commit / State 変化
  - State・Concern・Memory の変更
- 5. Core後処理
  - 配送
  - Experience Integration
  - 派生 Event
  - 予測 / G3
  - Scheduled Task

### 見出し

- カード番号は `1-1`, `2-1` のように段階とサブ処理を表す。
- 上部フローの `1`〜`5` と Event 詳細の見出しを一致させる。

## Out of scope

- 新しい DB query
- Debug UI の API 変更
- 処理内容そのものの変更

## Implementation notes

- `flowSection(number,title,content)` を page script に追加する。
- 上部フローは `data-stage` を持たせ、`#stage-N` へスクロールする。
- Event 詳細の各 section に `id="stage-N"` を付ける。
- 既存カードの内容は維持し、見出しと配置だけを変える。
- `#145` の decision / changes / post-process view を再利用する。
- page test の文言・番号を更新する。

## 実装メモ（完了）

- 上部フローを5段階に統一した。
- `flowSection` で Event 詳細を5セクションにまとめた。
- 上部フローの `data-stage` から対応 section へスクロールする。
- カード番号を段階番号へ統一した。
- レビュー: `docs/work/reviews/2026-12-02-issue-146.md`。

## Acceptance criteria

- [x] AC-146-1: 上部フローが5段階になる。
- [x] AC-146-2: 上部フローと Event 詳細の見出しが一致する。
- [x] AC-146-3: 上部フローをクリックすると対応 section へスクロールする。
- [x] AC-146-4: Event 詳細が5つの flow section にまとまる。
- [x] AC-146-5: 既存の判断・変化・後処理の表示内容を維持する。
- [x] AC-146-6: page test / tsc / lint が通る。

## Tests

- NFR-12: 上部フローに5段階が含まれる。
- NFR-12: Event 詳細に `stage-1`〜`stage-5` が含まれる。
- NFR-12: `data-stage` のクリックで `stage-N` へスクロールする。
- NFR-12: 既存の decision / changes / post-process の test を維持する。
