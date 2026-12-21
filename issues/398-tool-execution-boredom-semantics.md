---
created_at: 2026-12-21
status: done
type: fix
plan: []
requirements: [FR-9]
requires: agent
---

# 398 Tool実行量をboredomの根拠から外す

## Background

Tool実行は、体を持たないAgentにとって外界を観測し、働きかける行動そのものである。にもかかわらず、ProcessStateは直近のTool実行量が8件以上であることをboredomの根拠にしていた。Tool実行量は活動量・探索量・認知的負荷であり、同じ刺激の反復や進展のなさを直接示さない。

## Scope

- Tool実行量だけをboredomにしない。
- Tool実行量はProcessStateの活動量として残す。
- 同じTool・同じ入力・同じ結果の反復を選別し、その場合だけ低強度のboredomを作る。
- Tool失敗は退屈ではなく、既存のTool失敗signalとして扱う。
- promptと設計メモを現在の意味へ合わせる。

## Out of scope

- Tool実行回数による認知的負荷の新しい感情コード追加。
- Tool結果の意味分類そのものの変更。

## Implementation notes

- 同じToolでも結果が新しければboredomにしない。
- errorを持つTool実行は反復boredomの対象にしない。
- Tool実行量が多いこと自体はR_tの活動量signalとして保持する。

## Acceptance criteria

- [x] AC-1: toolCallLoadが高くても、それだけでboredomが作られない。
- [x] AC-2: 同じTool・入力・結果の反復だけがboredomの根拠になる。
- [x] AC-3: 同じToolでも結果が異なる場合はboredomにならない。
- [x] AC-4: Tool失敗は既存のTool失敗signalで扱われ、boredomにしない。
- [x] AC-5: promptと設計メモが更新され、unit testが追加される。

## Tests

- FR-9: Tool実行量だけではboredomにならない。
- FR-9: 同じTool結果の反復だけをboredomとして検出する。

## 実装メモ

- `toolCallLoad`からboredomを作る処理を削除した。
- 同じTool・入力・結果の成功実行が繰り返された場合だけ、低強度のboredomを作る。
- 失敗したTool実行は既存のTool失敗signalで扱う。
- prompt、設計メモ、FR-9要件、unit testを更新した。
- レビュー記録: [2026-12-21-issue-398](../docs/work/reviews/2026-12-21-issue-398.md)
