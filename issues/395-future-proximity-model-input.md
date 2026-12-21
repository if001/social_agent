---
created_at: 2026-12-21
status: done
type: fix
plan: []
requirements: [FR-9, FR-129]
requires: agent
---

# 395 FutureProximityをmodelの評価入力へ届ける

起点: [再レビュー](../docs/work/reviews/2026-12-20-emotion-motivation-implementation-review-2.md) M6

## Background

`futureProximity`はRuntimeの減衰保留に使われるが、Agent Core promptとDesire Selectorの入力に含まれない。設計のF_Eが未来接近を評価へ使う経路がmodelから利用できない。

## Dependencies

なし。

## Scope

- FutureProximityのID-free viewをAgent CoreとDesire Selectorへ渡す。
- 未来の予定接近を現在の感情・Desire判断に使えるようprompt/skillへ説明を加える。
- 既存の減衰保留挙動を維持する。

## Out of scope

- Scheduled Taskの実行・通知規則の変更。
- FutureProximityの保存形式変更。

## Implementation notes

- 予定の内部IDやtransport metadataは渡さない。
- 既存の未来近接viewの境界と減衰をそのまま使う。
- prompt長上限に注意する。

## Acceptance criteria

- [x] AC-1: Agent CoreとDesire SelectorがFutureProximityのID-free viewを受け取る。
- [x] AC-2: 未来接近が感情・Desireの判断材料になることをprompt/skillが説明する。
- [x] AC-3: 既存の減衰保留testが維持される。
- [x] AC-4: 入力viewのunit/contract testが追加される。

## Tests

- FR-9: 未来接近がAgent Coreの感情評価へ届く。
- FR-129: 未来接近が減衰保留とmodel入力の両方で同じ状態を使う。

## 実装メモ

- レビューで指摘された実装・テスト・資料を修正し、再レビューで残る正しさの問題がないことを確認した。
- レビュー記録: [2026-12-21-issue-395](../docs/work/reviews/2026-12-21-issue-395.md)
