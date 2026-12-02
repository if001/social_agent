---
created_at: 2026-12-02
status: done
type: fix
plan: []
requirements: [FR-76, FR-88, FR-94]
requires: human
---

# 155 人間の direct mention が Observation Gate で ignore されるのを修正する

元計画：なし（2026-12-02 のメンション調査）

## Background

Discord でユーザーが bot をメンションしても返信されない事象を調査した。

`AgentRuntime` は `ObservationGate` を `isObservedPeer` の外側で全 Event に対して
実行していた。そのため、人間からの direct mention でも Gate が `ignore` を返すと
`recordIgnoredObservation` で終了し、Agent Core に到達しなかった。

Observation Gate は「allowlist peer の、自分宛てではない投稿」だけを対象とする設計であり、
人間の direct mention は対象外である。

## Scope

- `ObservationGate.decide` を `isObservedPeer` のときだけ呼ぶ
- 人間の direct mention / peer の direct reply は Gate を bypass する
- direct mention は既存の Conversation Goal Composer → Agent Core へ進む
- direct では Gate claim / release も行わない
- 回帰 test を追加

## Out of scope

- Conversation Goal Composer 失敗時の direct mention の扱い
- owner / channel / guild allowlist の変更
- Idle Conversation Gate

## 実装メモ（完了）

- `ObservationGate.decide` を `isObservedPeer` の内側へ移動した。
- direct human mention / direct peer reply は Gate を bypass する。
- レビュー: `docs/work/reviews/2026-12-02-issue-155.md`。

## Acceptance criteria

- [x] AC-155-1: direct human message では ObservationGate.decide が呼ばれない。
- [x] AC-155-2: Gate が ignore を返す設定でも direct mention は Agent Core に到達する。
- [x] AC-155-3: observed peer では従来どおり Gate が呼ばれる。
- [x] AC-155-4: test / tsc / lint が通る。
