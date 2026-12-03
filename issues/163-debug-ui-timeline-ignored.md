---
created_at: 2026-12-03
status: done
type: fix
plan: []
requirements: [NFR-12]
requires: agent
---

# 163 Debug UI Timeline に ignore と通常メッセージを表示する

元計画：なし（2026-12-03 の Timeline 調査）

## Background

aka には通常メッセージ Event と Observation Gate の ignore Event が保存されているが、
Timeline で確認できない。

- `listEvents` の上限が100件
- page の Status filter が `完了 / 失敗 / 処理中 / Runなし` に固定され、
  `ignored` を選べない
- `statusOf` が `ignored` をそのまま返し、表示名が「無視」にならない
- 直近の上限で ignore 行が範囲外になり得る

## Scope

- `listEvents` の上限を500件へ拡大
- page の Event 取得を500件へ変更
- Status filter を実際の Event status から生成
- `ignored` を「無視」と表示
- 回帰 test を追加

## 実装メモ（完了）

- Event 取得上限を500件に拡大した。
- Status filter を実際の status から生成し、無視を追加した。
- レビュー: `docs/work/reviews/2026-12-03-issue-163.md`。

## Acceptance criteria

- [x] AC-163-1: ignored Event が Timeline に表示される。
- [x] AC-163-2: Status filter に「無視」がある。
- [x] AC-163-3: 通常メッセージ Event が500件範囲で表示される。
- [x] AC-163-4: test / tsc が通る。
