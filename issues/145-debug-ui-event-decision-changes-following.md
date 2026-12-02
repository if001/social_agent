---
created_at: 2026-12-02
status: done
type: change
plan: []
requirements: [NFR-12, FR-94]
requires: agent
---

# 145 Debug UI の Event 詳細を「判断・変化・後処理」に再構成する

元計画：なし（2026-12-02 の Debug UI レビュー）

## Background

現在の Event 詳細は、保存データをそのまま近い形で表示しており、次の混乱がある。

- カード4「評価・Desire・Action」に `run.result` をそのまま出しており、
  `state_changes` の `target` / `operation` と混同しやすい
- カード5「State・Concern・Memory の変更」が
  `{target:"mood",operation:"set"}` のような技術表現のまま
- `concernActivities` が同じ Concern に対して2件並び、
  「どの Concern が選ばれたか」が分からない
- カード6「Core後の処理」が Experience Integration だけに見えるが、
  実際は配送・派生Event・予測・G3・Scheduled Task も含む

## Dependencies

- なし

## Scope

### カード4: Agent Core の判断

表示:

- Selected Concern（今回 focused された Concern）
  - focus
  - concern ID
  - status
- Feeling（emotion / intensity）
- Desire（focus / intention）
- Action（type / content / recipient / no-external reason）
- failureReason

表示しない:

- `state_changes` の target / operation
- Tool 実行一覧
- budget / model call
- raw JSON（詳細にだけ残す）

### カード5: 結果としての変化

- Mood
  - 変化した感情だけ `before → after (+delta)`
- Concern
  - Concern ごとにグループ化
  - `focused` / `progressed` / `reviewed` などの時系列
  - `progress` で before / after が同じ場合は
    「内容変更なし（進展マーカー）」と表示
- Memory
  - created / updated / removed の件数と summary
- 上記以外の state change は詳細へ

### カード6: Core後の処理

次のサブカードに分割する。

- 6-1. 配送
  - destination / status / attempt / error
- 6-2. Experience Integration
  - status / applied / failureReason
- 6-3. 派生 Event
  - event / summary / status
- 6-4. 予測 / G3
  - predictions / evaluations / G3 tasks
- 6-5. Scheduled Task
  - instruction / executeAt / status / failureReason

### 詳細

各カードの「詳細を表示」に raw JSON を残す。
summary は人間が読める日本語ラベルにする。

## Out of scope

- Debug UI のサーバー API 変更
- 新しい DB query
- Agent Core の出力形式変更
- Debug UI の書込み

## Implementation notes

- 表示ロジックは `src/debug-ui/event-view.ts` の pure function に分離する。
- `page.ts` はその関数を browser script に埋め込む。
- `focused` activity を Selected Concern の正本とし、
  なければ snapshot の active Concern を fallback にする。
- `progress` の before/after は JSON 比較で「内容変更なし」を判定する。
- カード6は `followingSummary` を分割し、各サブカードを独立して表示する。
- raw JSON は details に残し、summary には出さない。
- 既存の `followingSummary` を参照する test / page 文言を更新する。

## 実装メモ（完了）

- `src/debug-ui/event-view.ts` に表示用 pure function を分離した。
- カード4に Selected Concern を追加し、state changes / budget / tool を外した。
- カード5を Mood / Concern timeline / Memory に整理した。
- カード6を5つのサブカードへ分割した。
- raw JSON は詳細に残した。
- レビュー: `docs/work/reviews/2026-12-02-issue-145.md`。

## Acceptance criteria

- [x] AC-145-1: カード4に Selected Concern が表示される。
- [x] AC-145-2: カード4から state change / budget / tool の raw 表示が外れる。
- [x] AC-145-3: カード5の Mood が変化した感情だけ before → after で表示される。
- [x] AC-145-4: カード5の Concern が Concern ごとに activity timeline で表示される。
- [x] AC-145-5: before/after が同じ progress が「内容変更なし」と表示される。
- [x] AC-145-6: カード6が配送 / Integration / 派生Event / 予測G3 / Scheduled に分割される。
- [x] AC-145-7: raw JSON は詳細にだけ残る。
- [x] AC-145-8: Unit test と `tsc` / lint が通る。

## Tests

- NFR-12: focused activity から Selected Concern を解決する。
- NFR-12: mood の差分だけを抽出する。
- NFR-12: 同じ Concern の focused / progressed を1つの timeline にまとめる。
- NFR-12: before/after が同じ progress を「内容変更なし」にする。
- NFR-12: カード6の5セクションを生成する。
- NFR-12: 既存の HTML escaping / query ownership test を維持する。
