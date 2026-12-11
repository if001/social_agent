---
created_at: 2026-12-11
status: done
type: change
plan: []
requirements: [NFR-12]
requires: agent
---

# 276 Debug UIでconcern-formation/dueの実行なしを表示する

## Background

concern-formationはAgent CoreとDesire Selectorを通らないが、
Debug UIでは合成Desire/Actionが実際の実行結果のように表示されていた。

## Scope

- targetKind=concern-formation / concern-dueをRuntime専用分岐として検出
- Desire Selector / Agent Core欄を「実行なし」表示へ変更
- 合成ActionとRuntime処理理由を表示
- testを追加

## Acceptance criteria

- [x] Runtime専用分岐が表示される。
- [x] Selector/Agent Coreが実行なしと分かる。
- [x] 全testが通る。
